"""SENTINEL — Independent Virtual IoT Device Simulator (Milestone 6).

Provides:
  - SimulatorManager: runs multiple independent devices without duplicate instances.
  - Interactive terminal menu (options 1–8) with Ctrl+C graceful shutdown.
  - Non-interactive CLI mode (--device, --count, --seed, --json) for automated tests.

Run from the SENTINEL root using the existing backend virtual environment:
  .\\backend\\.venv\\Scripts\\python.exe -m iot_simulator.main
"""

from __future__ import annotations

import argparse
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional, Sequence

from iot_simulator.config import (
    DEFAULT_RANDOM_SEED,
    DEFAULT_REPORTING_INTERVAL,
    SUPPORTED_MODES,
    DeviceConfig,
    default_device_configs,
    load_configs_from_json,
    validate_mode,
    validate_reporting_interval,
    validate_unique_device_ids,
)
from iot_simulator.devices import BaseDevice, create_device
from iot_simulator.telemetry import (
    ConsolePublisher,
    GroundTruthRecorder,
    TelemetryPublisher,
    serialize_telemetry,
)


class CompositePublisher(TelemetryPublisher):
    """Publishes each telemetry message to multiple publishers (e.g., console + MQTT)."""

    def __init__(self, publishers: list[TelemetryPublisher]) -> None:
        self._publishers = list(publishers)

    def publish(self, message: dict) -> None:
        for pub in self._publishers:
            pub.publish(message)


DEFAULT_VIRTUAL_START = datetime(2026, 1, 1, 0, 0, 0, tzinfo=timezone.utc)


class VirtualDeviceClock:
    """Deterministic UTC clock advancing by reporting_interval on each call."""

    def __init__(self, start: datetime, step_seconds: int) -> None:
        self._current = start.astimezone(timezone.utc) if start.tzinfo else start.replace(tzinfo=timezone.utc)
        self._step = timedelta(seconds=step_seconds)

    def __call__(self) -> datetime:
        ts = self._current
        self._current += self._step
        return ts


class SimulatorManager:
    """Manages independent virtual IoT devices inside a single simulator process."""

    def __init__(
        self,
        configs: list[DeviceConfig],
        *,
        publisher: Optional[TelemetryPublisher] = None,
        ground_truth: Optional[GroundTruthRecorder] = None,
        clock: Optional[Callable[[], datetime]] = None,
        clock_factory: Optional[Callable[[DeviceConfig], Callable[[], datetime]]] = None,
    ) -> None:
        validate_unique_device_ids(configs)
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._worker: Optional[threading.Thread] = None
        self._next_due: dict[str, float] = {}

        self.publisher: TelemetryPublisher = publisher or ConsolePublisher(compact=True)
        self.ground_truth: GroundTruthRecorder = ground_truth or GroundTruthRecorder()
        self.devices: dict[str, BaseDevice] = {
            cfg.device_id: create_device(
                cfg,
                clock=clock_factory(cfg) if clock_factory is not None else clock,
            )
            for cfg in configs
        }

    def list_devices(self) -> list[BaseDevice]:
        with self._lock:
            return list(self.devices.values())

    def get_device(self, device_id: str) -> BaseDevice:
        key = device_id.strip()
        with self._lock:
            if key not in self.devices:
                raise KeyError(f"Unknown device_id: {device_id!r}")
            return self.devices[key]

    def start_device(self, device_id: str, *, emit_immediately: bool = False) -> bool:
        """Start one device. Returns False if it is already running (prevents duplicates)."""
        with self._lock:
            device = self.devices.get(device_id)
            if device is None:
                raise KeyError(f"Unknown device_id: {device_id!r}")
            if device.operational_status == "online":
                return False
            device.start()
            now_mono = time.monotonic()
            self._next_due[device_id] = (
                now_mono if emit_immediately else now_mono + device.reporting_interval
            )
            return True

    def start_all(self, *, emit_immediately: bool = False) -> list[str]:
        started: list[str] = []
        for dev in self.list_devices():
            if self.start_device(dev.device_id, emit_immediately=emit_immediately):
                started.append(dev.device_id)
        return started

    def stop_device(self, device_id: str) -> bool:
        with self._lock:
            device = self.devices.get(device_id)
            if device is None:
                raise KeyError(f"Unknown device_id: {device_id!r}")
            was_online = device.operational_status == "online"
            device.stop()
            self._next_due.pop(device_id, None)
            return was_online

    def stop_all(self) -> None:
        with self._lock:
            for dev in self.devices.values():
                dev.stop()
            self._next_due.clear()

    def set_device_mode(self, device_id: str, mode: str) -> None:
        valid = validate_mode(mode)
        with self._lock:
            device = self.devices.get(device_id)
            if device is None:
                raise KeyError(f"Unknown device_id: {device_id!r}")
            device.set_mode(valid)
            if valid == "offline":
                self._next_due.pop(device_id, None)

    def restore_device_normal(self, device_id: str) -> dict:
        """Restore a device to online/normal mode and reinitialize its schedule safely.

        Never creates duplicate scheduler threads and preserves sequence numbers.
        """
        with self._lock:
            device = self.devices.get(device_id)
            if device is None:
                raise KeyError(f"Unknown device_id: {device_id!r}")
            was_offline = device.operational_status == "offline"
            device.restore_normal()
            if was_offline or device_id not in self._next_due:
                self._next_due[device_id] = time.monotonic() + device.reporting_interval
            return device.status_snapshot()

    def emit_once(self, device_id: str, *, publish: bool = True) -> Optional[dict]:
        """Generate one telemetry message for a single device if it is online."""
        with self._lock:
            device = self.devices.get(device_id)
            if device is None:
                raise KeyError(f"Unknown device_id: {device_id!r}")
            message = device.generate_telemetry()
            mode_snapshot = device.simulation_mode

        if message is not None:
            if self.ground_truth.enabled:
                self.ground_truth.record(message, simulation_mode=mode_snapshot)
            if publish:
                self.publisher.publish(message)
        return message

    def start_scheduler(self, *, publish_ticks: bool = False, poll_seconds: float = 0.25) -> None:
        """Start the single background ticker thread (no-op if already running)."""
        if self._worker is not None and self._worker.is_alive():
            return
        self._stop_event.clear()

        def _loop() -> None:
            while not self._stop_event.is_set():
                now_mono = time.monotonic()
                due_ids: list[str] = []
                with self._lock:
                    for dev_id, dev in self.devices.items():
                        if dev.operational_status != "online" or dev.simulation_mode == "offline":
                            continue
                        due_at = self._next_due.get(dev_id, now_mono + dev.reporting_interval)
                        if now_mono >= due_at:
                            due_ids.append(dev_id)
                            self._next_due[dev_id] = now_mono + dev.reporting_interval

                for dev_id in due_ids:
                    if self._stop_event.is_set():
                        break
                    self.emit_once(dev_id, publish=publish_ticks)

                self._stop_event.wait(timeout=poll_seconds)

        self._worker = threading.Thread(target=_loop, name="sentinel-sim-loop", daemon=True)
        self._worker.start()

    def shutdown(self) -> None:
        """Gracefully stop background thread and mark all virtual devices offline."""
        self._stop_event.set()
        if self._worker is not None and self._worker.is_alive():
            self._worker.join(timeout=2.0)
        self._worker = None
        self.stop_all()


# ------------------------------------------------------------------------------
# Interactive Terminal Helpers
# ------------------------------------------------------------------------------

def _print_banner() -> None:
    print()
    print("=========================================")
    print("SENTINEL — Virtual IoT Simulator")
    print("=========================================")
    print("Standalone synthetic prototype (no backend/MQTT)")
    print()
    print("1. Start all virtual devices")
    print("2. Start a selected device")
    print("3. Stop a selected device")
    print("4. Change device behaviour")
    print("5. Restore normal behaviour")
    print("6. Display device status")
    print("7. Show latest telemetry")
    print("8. Exit")
    print()


def _print_status_table(manager: SimulatorManager) -> None:
    print()
    print(f"{'ID':<9} {'TYPE':<20} {'STATUS':<9} {'MODE':<10} {'INT':<5} {'SEQ':<5} NAME")
    print("-" * 78)
    for dev in manager.list_devices():
        snap = dev.status_snapshot()
        print(
            f"{snap['device_id']:<9} {snap['device_type']:<20} "
            f"{snap['operational_status']:<9} {snap['simulation_mode']:<10} "
            f"{snap['reporting_interval']:<5} {snap['sequence_number']:<5} "
            f"{snap['device_name']}"
        )
    print()


def _select_device(manager: SimulatorManager) -> Optional[BaseDevice]:
    devices = manager.list_devices()
    print("\nAvailable devices:")
    for idx, dev in enumerate(devices, start=1):
        print(f"  {idx}. {dev.device_id} — {dev.device_name} ({dev.device_type})")
    choice = input("Enter device number or ID (blank to cancel): ").strip()
    if not choice:
        return None
    if choice.isdigit():
        num = int(choice)
        if 1 <= num <= len(devices):
            return devices[num - 1]
    for dev in devices:
        if dev.device_id.lower() == choice.lower():
            return dev
    print(f"Invalid device selection: {choice!r}")
    return None


def run_interactive_menu(manager: SimulatorManager, *, publish_ticks: bool = False) -> int:
    # Keep prompts clean and readable: background thread updates latest telemetry
    # without interrupting input(); when MQTT is active, periodic ticks publish over MQTT.
    manager.start_scheduler(publish_ticks=publish_ticks)
    try:
        while True:
            _print_banner()
            choice = input("Select an option (1-8): ").strip()

            if choice == "1":
                started = manager.start_all(emit_immediately=True)
                if started:
                    print(f"Started devices: {', '.join(started)}")
                else:
                    print("All virtual devices are already running.")

            elif choice == "2":
                dev = _select_device(manager)
                if dev:
                    started = manager.start_device(dev.device_id, emit_immediately=True)
                    if started:
                        print(f"Started {dev.device_id} ({dev.device_name}).")
                    else:
                        print(f"{dev.device_id} is already running (duplicate start prevented).")

            elif choice == "3":
                dev = _select_device(manager)
                if dev:
                    stopped = manager.stop_device(dev.device_id)
                    if stopped:
                        print(f"Stopped {dev.device_id} — marked offline.")
                    else:
                        print(f"{dev.device_id} is already offline.")

            elif choice == "4":
                dev = _select_device(manager)
                if dev:
                    print(f"Modes: {', '.join(SUPPORTED_MODES)}")
                    mode = input("Enter new behaviour mode: ").strip().lower()
                    try:
                        manager.set_device_mode(dev.device_id, mode)
                        print(f"{dev.device_id} behaviour set to '{mode}'.")
                    except ValueError as exc:
                        print(f"Error: {exc}")

            elif choice == "5":
                dev = _select_device(manager)
                if dev:
                    snap = manager.restore_device_normal(dev.device_id)
                    print(
                        f"{snap['device_id']} restored — status: {snap['operational_status']}, "
                        f"mode: {snap['simulation_mode']}, next report in {snap['reporting_interval']}s."
                    )

            elif choice == "6":
                _print_status_table(manager)

            elif choice == "7":
                print()
                for dev in manager.list_devices():
                    latest = dev.latest_telemetry
                    if latest is None:
                        print(f"[{dev.device_id}] No telemetry emitted yet.")
                    else:
                        print(serialize_telemetry(latest, pretty=True))
                print()

            elif choice == "8":
                print("Shutting down virtual devices...")
                break

            else:
                print("Please enter a valid option between 1 and 8.")
    except (KeyboardInterrupt, EOFError):
        print("\nInterrupt received — shutting down virtual devices gracefully...")
    finally:
        manager.shutdown()
    return 0


# ------------------------------------------------------------------------------
# CLI Entry Point & Fixed-Count Mode
# ------------------------------------------------------------------------------

def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="iot_simulator",
        description="SENTINEL independent virtual IoT device simulator (synthetic local telemetry).",
    )
    parser.add_argument(
        "--config",
        help="Path to a JSON configuration file defining virtual devices.",
    )
    parser.add_argument(
        "--device",
        help="Device ID to run in CLI mode (e.g. DEV-001).",
    )
    parser.add_argument(
        "--count",
        type=int,
        help="Generate exactly N telemetry readings and exit automatically.",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=DEFAULT_RANDOM_SEED,
        help=f"Base random seed for reproducible output (default: {DEFAULT_RANDOM_SEED}).",
    )
    parser.add_argument(
        "--interval",
        type=int,
        help=f"Override reporting interval in seconds (1–3600; default: {DEFAULT_REPORTING_INTERVAL}).",
    )
    parser.add_argument(
        "--mode",
        choices=SUPPORTED_MODES,
        default="normal",
        help="Initial simulation mode for CLI runs (default: normal).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print each telemetry message as JSON.",
    )
    parser.add_argument(
        "--pretty",
        action="store_true",
        help="Pretty-print JSON telemetry output.",
    )
    parser.add_argument(
        "--stream",
        action="store_true",
        help="Continuously emit telemetry to console until Ctrl+C.",
    )
    parser.add_argument(
        "--list",
        action="store_true",
        help="List configured virtual devices and exit.",
    )
    parser.add_argument(
        "--ground-truth-file",
        help="Optional separate JSONL path to record simulation labels (disabled by default).",
    )
    parser.add_argument(
        "--mqtt",
        action="store_true",
        help="Publish telemetry to the local Mosquitto MQTT broker (requires paho-mqtt and mqtt/.env).",
    )
    parser.add_argument(
        "--console",
        action="store_true",
        help="Also print telemetry to the console when --mqtt is enabled.",
    )
    parser.add_argument(
        "--mqtt-env",
        help="Optional path to a local .env file with MQTT settings.",
    )
    return parser


def _load_configs(args: argparse.Namespace) -> list[DeviceConfig]:
    if args.config:
        configs = load_configs_from_json(args.config)
    else:
        interval = args.interval if args.interval is not None else DEFAULT_REPORTING_INTERVAL
        configs = default_device_configs(reporting_interval=interval, base_seed=args.seed)

    if args.config and (args.interval is not None or args.seed is not None):
        updated: list[DeviceConfig] = []
        for idx, cfg in enumerate(configs):
            updated.append(
                DeviceConfig(
                    device_id=cfg.device_id,
                    device_name=cfg.device_name,
                    device_type=cfg.device_type,
                    reporting_interval=(
                        validate_reporting_interval(args.interval)
                        if args.interval is not None
                        else cfg.reporting_interval
                    ),
                    seed=(args.seed + idx) if args.seed is not None else cfg.seed,
                )
            )
        configs = updated
    return validate_unique_device_ids(configs)


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    if args.count is not None and args.count < 0:
        parser.error("--count must be >= 0.")

    try:
        configs = _load_configs(args)
    except (OSError, ValueError) as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 2

    console_pub = ConsolePublisher(
        pretty=args.pretty,
        compact=not (args.json or args.pretty),
    )
    mqtt_router = None
    if args.mqtt:
        try:
            from mqtt.config import load_device_mqtt_settings
            from mqtt.publisher import DeviceMqttPublisherRouter, MqttPublisher

            selected_ids = (
                [args.device]
                if args.device
                else [cfg.device_id for cfg in configs]
            )
            per_device_pubs = {
                dev_id: MqttPublisher(
                    load_device_mqtt_settings(dev_id, env_file=args.mqtt_env)
                )
                for dev_id in selected_ids
            }
            mqtt_router = DeviceMqttPublisherRouter(per_device_pubs)
        except (ImportError, RuntimeError, ValueError) as exc:
            print(f"MQTT setup error: {exc}", file=sys.stderr)
            return 2

        connected, failed = mqtt_router.connect_all()
        if not connected or failed:
            if failed:
                print(
                    f"Could not authenticate/connect device(s): {', '.join(failed)}. "
                    "Verify mqtt/.env, mqtt/passwd, and mqtt/acl.local (or run `python -m mqtt.setup_device_auth`).",
                    file=sys.stderr,
                )
            else:
                print(
                    "Could not connect to local MQTT broker. Console-only mode remains available without --mqtt.",
                    file=sys.stderr,
                )
            mqtt_router.disconnect_all()
            return 1

        publisher: TelemetryPublisher = (
            CompositePublisher([console_pub, mqtt_router]) if args.console else mqtt_router
        )
    else:
        publisher = console_pub

    ground_truth = GroundTruthRecorder(args.ground_truth_file)

    # Fixed-count CLI uses a deterministic per-device virtual clock so identical
    # seeds & configs always produce identical readings and cumulative energy.
    # Interactive and --stream modes continue using real wall-clock elapsed time.
    clock_factory = (
        (lambda cfg: VirtualDeviceClock(DEFAULT_VIRTUAL_START, cfg.reporting_interval))
        if args.count is not None
        else None
    )
    manager = SimulatorManager(
        configs,
        publisher=publisher,
        ground_truth=ground_truth,
        clock_factory=clock_factory,
    )

    if args.list:
        _print_status_table(manager)
        if mqtt_router is not None:
            mqtt_router.disconnect_all()
        return 0

    try:
        # Fixed-count non-interactive CLI mode (for tests & scripts — zero sleep delay!)
        if args.count is not None:
            targets = (
                [args.device]
                if args.device
                else [dev.device_id for dev in manager.list_devices()]
            )
            try:
                for dev_id in targets:
                    if args.mode == "offline":
                        manager.set_device_mode(dev_id, "offline")
                    else:
                        manager.start_device(dev_id)
                        manager.set_device_mode(dev_id, args.mode)
            except KeyError as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 2

            for _ in range(args.count):
                for dev_id in targets:
                    manager.emit_once(dev_id, publish=True)
            return 0

        # Continuous streaming CLI mode
        if args.stream:
            targets = (
                [args.device]
                if args.device
                else [dev.device_id for dev in manager.list_devices()]
            )
            try:
                for dev_id in targets:
                    if args.mode == "offline":
                        manager.set_device_mode(dev_id, "offline")
                    else:
                        manager.start_device(dev_id, emit_immediately=True)
                        manager.set_device_mode(dev_id, args.mode)
            except KeyError as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 2

            manager.start_scheduler(publish_ticks=True)
            print("Streaming synthetic telemetry. Press Ctrl+C to stop.", file=sys.stderr)
            try:
                while True:
                    time.sleep(0.5)
            except KeyboardInterrupt:
                print("\nStopping stream gracefully...", file=sys.stderr)
            return 0

        # Default: Interactive terminal menu
        return run_interactive_menu(manager, publish_ticks=bool(mqtt_router))
    finally:
        manager.shutdown()
        if mqtt_router is not None:
            print(f"[SENTINEL MQTT PUB] Final stats: {mqtt_router.stats()}", file=sys.stderr)
            mqtt_router.disconnect_all()


if __name__ == "__main__":
    raise SystemExit(main())
