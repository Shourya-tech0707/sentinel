# ==============================================================================
# FastAPI MQTT Ingestion Service (Milestone 7.2.1 — Startup Recovery)
# ==============================================================================
# Bridges `mqtt/` subscriber + validator into FastAPI lifespan cleanly:
#   - Non-blocking startup & bounded exponential backoff (1, 2, 4, 8, 15s)
#   - Automatic recovery if Mosquitto starts AFTER FastAPI or restarts later
#   - Stops retrying immediately on invalid credentials (no infinite loops)
#   - Single subscriber client, single network loop, single DB worker thread
#   - Fresh SQLAlchemy session per background DB message (never shared)
#
# Single-process design note:
#   Run Uvicorn with 1 worker (default) when SENTINEL_MQTT_ENABLED=true so only
#   one subscriber connects to Mosquitto.

from __future__ import annotations

from contextlib import contextmanager
import os
import queue
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Optional

from sqlalchemy.orm import Session

# Ensure SENTINEL root is importable when Uvicorn runs with --app-dir backend
_ROOT_DIR = str(Path(__file__).resolve().parents[2])
if _ROOT_DIR not in sys.path:
    sys.path.insert(0, _ROOT_DIR)

from mqtt.config import MqttSettings, load_mqtt_settings  # noqa: E402
from mqtt.subscriber import TelemetrySubscriber  # noqa: E402
from mqtt.topics import TELEMETRY_SUBSCRIBE_TOPIC  # noqa: E402
from mqtt.validator import validate_telemetry_payload  # noqa: E402
from services.telemetry_service import (  # noqa: E402
    DeviceMapping,
    ingest_telemetry_event,
    load_device_mappings,
)

DEFAULT_QUEUE_MAX_SIZE = 256
RETRY_BACKOFF_SECONDS: tuple[float, ...] = (1.0, 2.0, 4.0, 8.0, 15.0)
_SENTINEL_STOP = object()


def is_mqtt_enabled() -> bool:
    return os.environ.get("SENTINEL_MQTT_ENABLED", "false").strip().lower() in (
        "1",
        "true",
        "yes",
    )


class MqttIngestionService:
    """Bounded-queue background MQTT consumer with automatic broker startup recovery."""

    def __init__(
        self,
        session_factory: Callable[[], Session],
        *,
        enabled: Optional[bool] = None,
        settings: Optional[MqttSettings] = None,
        mappings: Optional[dict[str, DeviceMapping]] = None,
        max_queue_size: int = DEFAULT_QUEUE_MAX_SIZE,
        subscriber_factory: Optional[Callable[..., Any]] = None,
        backoff_schedule: tuple[float, ...] = RETRY_BACKOFF_SECONDS,
        log_fn: Callable[[str], None] = print,
    ) -> None:
        self._session_factory = session_factory
        self._enabled = is_mqtt_enabled() if enabled is None else enabled
        self._settings = settings
        self._explicit_mappings = mappings
        self._mappings: dict[str, DeviceMapping] = {}
        self._max_queue_size = max(1, int(max_queue_size))
        self._subscriber_factory = subscriber_factory
        self._backoff_schedule = backoff_schedule or RETRY_BACKOFF_SECONDS
        self._log_fn = log_fn

        self._queue: queue.Queue[Any] = queue.Queue(maxsize=self._max_queue_size)
        self._stop_event = threading.Event()
        self._worker: Optional[threading.Thread] = None
        self._supervisor: Optional[threading.Thread] = None
        self._subscriber: Any = None
        self._started = False
        self._state = "disabled" if not self._enabled else "disconnected"
        self._last_error: Optional[str] = None
        self._last_log_at = 0.0
        self._lock = threading.Lock()

        self._pending = {}

        # Safe counters (no credentials or raw payloads)
        self.accepted_count = 0
        self.duplicate_count = 0
        self.rejected_count = 0
        self.dropped_count = 0
        self.error_count = 0
        self.connect_attempts = 0
        self.mapping_warning: Optional[str] = None

    @property
    def is_subscribed(self) -> bool:
        return bool(self._subscriber is not None and getattr(self._subscriber, "is_subscribed", False))

    def _log_throttled(self, message: str, min_interval: float = 10.0) -> None:
        now = time.monotonic()
        if now - self._last_log_at >= min_interval:
            self._last_log_at = now
            self._log_fn(message)

    def get_mqtt_state(self) -> str:
        """Return safe health state: disabled|connecting|connected|disconnected|error."""
        if not self._enabled:
            return "disabled"
        if self._state == "error":
            return "error"
        if self._subscriber is None:
            return self._state
        if getattr(self._subscriber, "auth_failed", False):
            return "error"
        if getattr(self._subscriber, "is_connected", False):
            # Report 'connected' only once SUBACK is acknowledged
            return "connected" if self.is_subscribed else "connecting"
        return self._state

    def _enqueue_message(self, topic: str, payload: bytes | str) -> None:
        """Fast non-blocking callback invoked on MQTT network thread — NO DB I/O here."""
        received_at = datetime.now(timezone.utc)
        try:
            self._queue.put_nowait((topic, payload, received_at))
        except queue.Full:
            with self._lock:
                self.dropped_count += 1

    @contextmanager
    def authorize_event(self, message, target):
        """Allow one server-generated event only during its publish request."""
        key = (message["device_id"], message["event_id"])
        with self._lock:
            self._pending[key] = target
        try:
            yield
        finally:
            with self._lock:
                self._pending.pop(key, None)

    def _process_one(self, topic: str, payload: bytes | str, received_at: datetime) -> None:
        try:
            validated = validate_telemetry_payload(
                payload,
                topic,
                max_payload_bytes=self._settings.max_payload_bytes if self._settings else 8192,
            )
        except ValueError:
            with self._lock:
                self.rejected_count += 1
            return

        # Dedicated SQLAlchemy session per background message (never shared across threads)
        db = self._session_factory()
        try:
            source = validated["device_id"]
            with self._lock:
                target = self._pending.get((source, validated["event_id"]))
            outcome = ingest_telemetry_event(
                db,
                validated,
                mappings={source: target} if target else self._mappings,
                topic=topic,
                received_at=received_at,
            )
        finally:
            db.close()

        with self._lock:
            if outcome.status == "accepted":
                self.accepted_count += 1
            elif outcome.status == "duplicate":
                self.duplicate_count += 1
            elif outcome.status == "rejected":
                self.rejected_count += 1
            else:
                self.error_count += 1

    def _worker_loop(self) -> None:
        while True:
            item = self._queue.get()
            try:
                if item is _SENTINEL_STOP:
                    return
                topic, payload, received_at = item
                try:
                    self._process_one(topic, payload, received_at)
                except Exception:
                    with self._lock:
                        self.error_count += 1
                    self._log_throttled("[SENTINEL MQTT] Event processing failed.")
            finally:
                self._queue.task_done()

    def _supervisor_loop(self) -> None:
        """Maintains a single subscriber with bounded exponential backoff recovery."""
        attempt = 0

        while not self._stop_event.is_set():
            sub = self._subscriber
            if sub is None:
                return

            if getattr(sub, "auth_failed", False):
                self._state = "error"
                self._last_error = "MQTT authentication rejected."
                self._log_throttled(
                    "[SENTINEL MQTT] Halting automatic retries due to invalid broker credentials.",
                    min_interval=0.0,
                )
                return

            if getattr(sub, "is_connected", False):
                if getattr(sub, "is_subscribed", False):
                    if attempt > 0 or self._state != "connected":
                        self._log_fn("[SENTINEL MQTT] Broker connected and subscription acknowledged.")
                    self._state = "connected"
                    attempt = 0
                else:
                    self._state = "connecting"
                self._stop_event.wait(timeout=0.5)
                continue

            # Not connected — apply exponential backoff after the first attempt
            if attempt > 0:
                delay = self._backoff_schedule[min(attempt - 1, len(self._backoff_schedule) - 1)]
                self._state = "disconnected"
                self._log_throttled(
                    f"[SENTINEL MQTT] Broker unavailable — retrying connection in {delay:g}s."
                )
                if self._stop_event.wait(timeout=delay):
                    return

            if self._stop_event.is_set():
                return

            self._state = "connecting"
            with self._lock:
                self.connect_attempts += 1

            try:
                connected = sub.connect()
            except Exception as exc:
                self._state = "error"
                self._last_error = type(exc).__name__
                return

            if connected:
                if hasattr(sub, "wait_until_subscribed"):
                    sub.wait_until_subscribed(timeout=1.5)
                if getattr(sub, "auth_failed", False):
                    self._state = "error"
                    self._last_error = "MQTT authentication rejected."
                    return
                if getattr(sub, "is_subscribed", False):
                    self._state = "connected"
                    attempt = 0
                    self._log_fn("[SENTINEL MQTT] Broker connected and subscription acknowledged.")
                    continue
                if getattr(sub, "is_connected", False):
                    self._state = "connecting"
                    continue

            self._state = "disconnected"
            attempt += 1

    def start(self) -> None:
        """Start worker + non-blocking recovery supervisor (idempotent — no duplicates)."""
        with self._lock:
            if not self._enabled or self._started:
                return
            self._started = True
            self._stop_event.clear()
            self._state = "connecting"

        try:
            self._mappings = (
                dict(self._explicit_mappings)
                if self._explicit_mappings is not None
                else load_device_mappings()
            )
            if not self._mappings and os.getenv("SENTINEL_PRIVATE_BROKER") != "1":
                self.mapping_warning = (
                    "MQTT telemetry ingestion is enabled, but no valid device mappings are configured. "
                    "Incoming telemetry will be rejected until SENTINEL_MQTT_DEVICE_MAPPINGS points to a valid mapping file."
                )
                self._log_fn(f"[SENTINEL MQTT] Warning: {self.mapping_warning}")
            else:
                self.mapping_warning = None

            if self._settings is None:
                self._settings = load_mqtt_settings(
                    role="subscriber",
                    client_id="sentinel-backend-ingest",
                )
        except ValueError as exc:
            self._state = "error"
            self._last_error = str(exc)
            self._started = False
            self._log_fn("[SENTINEL MQTT] Configuration error — ingestion could not start.")
            return

        self._worker = threading.Thread(
            target=self._worker_loop,
            name="sentinel-mqtt-db-worker",
            daemon=True,
        )
        self._worker.start()

        enqueue = self._enqueue_message

        class _QueueingSubscriber(TelemetrySubscriber):
            def handle_raw_message(self, topic: str, payload: bytes | str) -> None:
                enqueue(topic, payload)

        factory = self._subscriber_factory or (
            lambda s: _QueueingSubscriber(
                s,
                output_fn=lambda _msg: None,
                json_output=True,
                subscribe_topic=TELEMETRY_SUBSCRIBE_TOPIC,
            )
        )
        self._subscriber = factory(self._settings)

        self._supervisor = threading.Thread(
            target=self._supervisor_loop,
            name="sentinel-mqtt-connector",
            daemon=True,
        )
        self._supervisor.start()

    def stop(self) -> None:
        """Cancel pending retries, disconnect subscriber, and drain/stop DB worker."""
        with self._lock:
            if not self._started:
                return
            self._started = False

        self._stop_event.set()
        if self._supervisor is not None and self._supervisor.is_alive():
            self._supervisor.join(timeout=2.5)
        self._supervisor = None

        if self._subscriber is not None:
            try:
                self._subscriber.disconnect()
            except Exception:
                pass
            self._subscriber = None

        if self._worker is not None and self._worker.is_alive():
            try:
                self._queue.put(_SENTINEL_STOP, timeout=1.0)
            except queue.Full:
                pass
            self._worker.join(timeout=3.0)
        self._worker = None

        if self._enabled and self._state != "error":
            self._state = "disconnected"

    def stats(self) -> dict[str, int]:
        with self._lock:
            return {
                "accepted": self.accepted_count,
                "duplicates": self.duplicate_count,
                "rejected": self.rejected_count,
                "dropped": self.dropped_count,
                "errors": self.error_count,
                "connect_attempts": self.connect_attempts,
                "queue_size": self._queue.qsize(),
            }
