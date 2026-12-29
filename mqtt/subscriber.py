"""Standalone MQTT telemetry subscriber for SENTINEL (Milestone 7.1).

Independent of the React frontend, FastAPI backend, SQLite database, and simulator.
Run from the SENTINEL root:
  .\\backend\\.venv\\Scripts\\python.exe -m mqtt.subscriber
  .\\backend\\.venv\\Scripts\\python.exe -m mqtt.subscriber --compact
  .\\backend\\.venv\\Scripts\\python.exe -m mqtt.subscriber --json
"""

from __future__ import annotations

import argparse
import json
import sys
import threading
import time
from typing import Any, Callable, Optional, Sequence

from mqtt.config import MqttSettings, load_mqtt_settings
from mqtt.topics import TELEMETRY_SUBSCRIBE_TOPIC
from mqtt.validator import EventDeduplicator, validate_telemetry_payload

try:
    import paho.mqtt.client as paho_mqtt
except ImportError:  # pragma: no cover
    paho_mqtt = None  # type: ignore[assignment]


def _default_client_factory(settings: MqttSettings) -> Any:
    if paho_mqtt is None:
        raise RuntimeError(
            "paho-mqtt is not installed in this environment. Install paho-mqtt 2.x inside backend/.venv."
        )
    return paho_mqtt.Client(
        callback_api_version=paho_mqtt.CallbackAPIVersion.VERSION2,
        client_id=settings.client_id,
        protocol=paho_mqtt.MQTTv311,
        clean_session=True,
    )


def _format_readable(message: dict[str, Any]) -> str:
    r = message["readings"]
    lines = [f"[{message['device_id']}] {message['device_type']}"]
    for key, val in r.items():
        if key == "temperature_c":
            lines.append(f"Temperature: {val} C")
        elif key == "humidity_percent":
            lines.append(f"Humidity: {val}%")
        elif key == "battery_percent":
            lines.append(f"Battery: {val}%")
        elif key == "cpu_usage_percent":
            lines.append(f"CPU Usage: {val}%")
        elif key == "data_transfer_kb":
            lines.append(f"Data Transfer: {val} KB")
        elif key == "voltage_v":
            lines.append(f"Voltage: {val} V")
        elif key == "current_a":
            lines.append(f"Current: {val} A")
        elif key == "power_w":
            lines.append(f"Power: {val} W")
        elif key == "energy_kwh":
            lines.append(f"Energy: {val} kWh")
        elif key == "vibration_mm_s":
            lines.append(f"Vibration: {val} mm/s")
        elif key == "operating_load_percent":
            lines.append(f"Operating Load: {val}%")
        else:
            label = key.replace("_", " ").title()
            lines.append(f"{label}: {val}")
    lines.append(f"Sequence: {message['sequence_number']}")
    lines.append(f"Timestamp: {message['timestamp']}")
    return "\n".join(lines)


class TelemetrySubscriber:
    """Validates, deduplicates, counts, and displays incoming MQTT telemetry."""

    def __init__(
        self,
        settings: Optional[MqttSettings] = None,
        *,
        client_factory: Optional[Callable[[MqttSettings], Any]] = None,
        output_fn: Callable[[str], None] = print,
        compact: bool = False,
        json_output: bool = False,
        subscribe_topic: str = TELEMETRY_SUBSCRIBE_TOPIC,
    ) -> None:
        self.settings = settings or load_mqtt_settings(role="subscriber")
        self._client_factory = client_factory or _default_client_factory
        self._output_fn = output_fn
        self._compact = compact
        self._json_output = json_output
        self.subscribe_topic = subscribe_topic

        self.deduplicator = EventDeduplicator(max_size=self.settings.dedup_max_size)
        self._client: Any = None
        self._loop_started = False
        self._connected = False
        self._subscribed = False
        self._auth_failed = False
        self._subscribed_event = threading.Event()
        self._last_error_at = 0.0

        # Runtime statistics
        self.accepted_count = 0
        self.rejected_count = 0
        self.duplicate_count = 0

    @property
    def is_connected(self) -> bool:
        return self._connected

    @property
    def is_subscribed(self) -> bool:
        return self._subscribed

    @property
    def auth_failed(self) -> bool:
        return self._auth_failed

    def wait_until_subscribed(self, timeout: float = 5.0) -> bool:
        """Block until the broker acknowledges subscription (SUBACK) or timeout."""
        return self._subscribed_event.wait(timeout=timeout)

    def _log_throttled(self, text: str, min_interval: float = 5.0) -> None:
        now = time.monotonic()
        if now - self._last_error_at >= min_interval:
            self._last_error_at = now
            self._output_fn(text)

    def _on_connect(self, client: Any, userdata: Any, flags: Any, reason_code: Any, properties: Any) -> None:
        rc_val = getattr(reason_code, "value", reason_code)
        is_failed = getattr(reason_code, "is_failure", False) or (isinstance(rc_val, int) and rc_val != 0)
        if is_failed:
            self._connected = False
            self._subscribed = False
            self._subscribed_event.clear()
            rc_text = str(reason_code).lower()
            # MQTT 3.1.1 codes 4 (Bad username/password) & 5 (Not authorized) or MQTT 5 auth failure
            if rc_val in (4, 5, 134, 135) or "not authorized" in rc_text or "bad user name" in rc_text:
                self._auth_failed = True
                self._log_throttled(
                    "[SENTINEL MQTT] Authentication rejected by broker — automatic retries halted. Check mqtt/.env credentials."
                )
            else:
                self._log_throttled(
                    f"[SENTINEL MQTT] Connection refused (code: {reason_code}). Check subscriber settings."
                )
            return

        self._auth_failed = False
        self._connected = True
        self._subscribed = False
        self._subscribed_event.clear()
        # Resubscribe cleanly inside on_connect so reconnects automatically restore subscriptions
        client.subscribe(self.subscribe_topic, qos=self.settings.qos)
        if not self._json_output:
            self._output_fn(
                f"\n[SENTINEL MQTT]\nBroker: Connected ({self.settings.host}:{self.settings.port})\n"
                f"Subscribed: {self.subscribe_topic}\n"
            )

    def _on_subscribe(
        self,
        client: Any,
        userdata: Any,
        mid: int,
        reason_code_list: Any,
        properties: Any,
    ) -> None:
        codes = reason_code_list if isinstance(reason_code_list, list) else [reason_code_list]
        failed = any(
            getattr(rc, "is_failure", False)
            or (isinstance(getattr(rc, "value", rc), int) and getattr(rc, "value", rc) >= 128)
            for rc in codes
        )
        if not failed:
            self._subscribed = True
            self._subscribed_event.set()

    def _on_disconnect(self, client: Any, userdata: Any, disconnect_flags: Any, reason_code: Any, properties: Any) -> None:
        self._connected = False
        self._subscribed = False
        self._subscribed_event.clear()
        rc_val = getattr(reason_code, "value", reason_code)
        if rc_val != 0:
            self._log_throttled(
                f"[SENTINEL MQTT] Broker disconnected (code: {reason_code}). Attempting reconnection..."
            )

    def _on_message(self, client: Any, userdata: Any, msg: Any) -> None:
        topic = getattr(msg, "topic", "")
        payload = getattr(msg, "payload", b"")
        self.handle_raw_message(topic, payload)

    def handle_raw_message(self, topic: str, payload: bytes | str) -> Optional[dict[str, Any]]:
        """Validate, deduplicate, and display one incoming message without crashing."""
        try:
            data = validate_telemetry_payload(
                payload,
                topic,
                max_payload_bytes=self.settings.max_payload_bytes,
            )
        except ValueError as exc:
            self.rejected_count += 1
            if not self._json_output:
                self._output_fn(
                    f"[REJECTED #{self.rejected_count}] Topic={topic!r} Reason={exc}"
                )
            return None

        if self.deduplicator.is_duplicate_and_record(data["event_id"]):
            self.duplicate_count += 1
            if not self._json_output:
                self._output_fn(
                    f"[DUPLICATE #{self.duplicate_count}] {data['device_id']} event_id={data['event_id']}"
                )
            return None

        self.accepted_count += 1
        if self._json_output:
            self._output_fn(json.dumps(data, separators=(",", ":"), allow_nan=False))
        elif self._compact:
            self._output_fn(
                f"[{data['timestamp']}] {data['device_id']} ({data['device_type']}) "
                f"#{data['sequence_number']} {json.dumps(data['readings'], allow_nan=False)} "
                f"| ok={self.accepted_count} rej={self.rejected_count} dup={self.duplicate_count}"
            )
        else:
            self._output_fn(
                f"\n{_format_readable(data)}\n"
                f"Stats: accepted={self.accepted_count}, rejected={self.rejected_count}, "
                f"duplicates={self.duplicate_count}"
            )
        return data

    def connect(self) -> bool:
        if self._client is None:
            client = self._client_factory(self.settings)
            if self.settings.username is not None:
                client.username_pw_set(self.settings.username, self.settings.password)
            client.reconnect_delay_set(
                min_delay=self.settings.reconnect_min_delay,
                max_delay=self.settings.reconnect_max_delay,
            )
            client.on_connect = self._on_connect
            client.on_subscribe = self._on_subscribe
            client.on_disconnect = self._on_disconnect
            client.on_message = self._on_message
            self._client = client

        if self._connected:
            return True

        try:
            self._client.connect(
                self.settings.host,
                self.settings.port,
                keepalive=self.settings.keepalive,
            )
        except OSError as exc:
            self._connected = False
            self._subscribed = False
            self._subscribed_event.clear()
            self._log_throttled(
                f"[SENTINEL MQTT] Broker unavailable at {self.settings.host}:{self.settings.port}: {exc}"
            )
            return False

        if not self._loop_started:
            self._client.loop_start()
            self._loop_started = True
        return True

    def disconnect(self) -> None:
        if self._client is not None:
            try:
                self._client.disconnect()
            except OSError:
                pass
            if self._loop_started:
                self._client.loop_stop()
                self._loop_started = False
        self._connected = False
        self._subscribed = False
        self._subscribed_event.clear()
        self._auth_failed = False

    def stats(self) -> dict[str, int]:
        return {
            "accepted": self.accepted_count,
            "rejected": self.rejected_count,
            "duplicates": self.duplicate_count,
        }


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="mqtt.subscriber",
        description="SENTINEL standalone local MQTT telemetry subscriber.",
    )
    parser.add_argument(
        "--compact",
        action="store_true",
        help="Print one compact line per accepted telemetry message.",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print validated JSON payloads only (one per line).",
    )
    parser.add_argument(
        "--env-file",
        help="Optional path to a local .env file containing MQTT settings.",
    )
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    try:
        settings = load_mqtt_settings(role="subscriber", env_file=args.env_file)
    except ValueError as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 2

    sub = TelemetrySubscriber(
        settings,
        compact=args.compact,
        json_output=args.json,
    )
    if not sub.connect():
        print("Exiting — start the local Mosquitto broker and verify mqtt/.env credentials.", file=sys.stderr)
        return 1

    try:
        while True:
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\n[SENTINEL MQTT] Shutting down subscriber cleanly...", file=sys.stderr)
    finally:
        sub.disconnect()
        print(f"[SENTINEL MQTT] Final stats: {sub.stats()}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
