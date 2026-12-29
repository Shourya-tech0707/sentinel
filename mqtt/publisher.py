"""MQTT publisher & per-device identity router for SENTINEL (Paho MQTT 2.x).

Uses:
  - Callback API version 2
  - MQTT 3.1.1 over local loopback
  - QoS 1 with retain=False for ordinary telemetry
  - Individual credentials & bound_device_id per virtual device (Milestone B8)
  - Bounded inflight tracking distinguishing queued vs broker-acknowledged messages
"""

from __future__ import annotations

import json
import threading
import time
from collections import deque
from dataclasses import dataclass
from typing import Any, Callable, Optional

from mqtt.config import MqttSettings, load_mqtt_settings
from mqtt.topics import build_telemetry_topic

try:
    import paho.mqtt.client as paho_mqtt
except ImportError:  # pragma: no cover - surfaced clearly if paho missing
    paho_mqtt = None  # type: ignore[assignment]


@dataclass(frozen=True)
class PublishResult:
    """Explicit outcome distinguishing queued vs broker-acknowledged delivery."""

    queued: bool
    acknowledged: bool
    topic: str
    mid: Optional[int] = None
    error: Optional[str] = None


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


class MqttPublisher:
    """Publishes standardized telemetry JSON messages through one MQTT client.

    When ``settings.bound_device_id`` is set (Milestone B8), this publisher is
    strictly locked to that device's identity and topic so one device cannot
    publish messages claiming to be another device.
    """

    def __init__(
        self,
        settings: Optional[MqttSettings] = None,
        *,
        client_factory: Optional[Callable[[MqttSettings], Any]] = None,
        log_fn: Callable[[str], None] = print,
    ) -> None:
        self.settings = settings or load_mqtt_settings(role="publisher")
        self._client_factory = client_factory or _default_client_factory
        self._log_fn = log_fn

        self._lock = threading.Lock()
        self._connected_event = threading.Event()
        self._connected = False
        self._auth_failed = False
        self._loop_started = False
        self._client: Any = None
        self._pending_events: dict[int, threading.Event] = {}
        self._recent_mids: deque[int] = deque(maxlen=self.settings.max_queue_size)
        self._last_error_at = 0.0

        # Simple runtime counters
        self.queued_count = 0
        self.acknowledged_count = 0
        self.failed_count = 0

    @property
    def is_connected(self) -> bool:
        return self._connected

    @property
    def auth_failed(self) -> bool:
        return self._auth_failed

    def _log_throttled(self, message: str, min_interval: float = 5.0) -> None:
        now = time.monotonic()
        if now - self._last_error_at >= min_interval:
            self._last_error_at = now
            self._log_fn(message)

    def _on_connect(self, client: Any, userdata: Any, flags: Any, reason_code: Any, properties: Any) -> None:
        rc_val = getattr(reason_code, "value", reason_code)
        is_failed = getattr(reason_code, "is_failure", False) or (isinstance(rc_val, int) and rc_val != 0)
        if is_failed:
            self._connected = False
            rc_text = str(reason_code).lower()
            if rc_val in (4, 5, 134, 135) or "not authorized" in rc_text or "bad user name" in rc_text:
                self._auth_failed = True
                self._log_throttled(
                    f"[SENTINEL MQTT PUB:{self.settings.client_id}] Authentication rejected by broker. Check device credentials and ACL rules."
                )
            else:
                self._log_throttled(
                    f"[SENTINEL MQTT PUB:{self.settings.client_id}] Connection refused by broker (code: {reason_code})."
                )
            self._connected_event.set()
            return
        self._auth_failed = False
        self._connected = True
        self._connected_event.set()
        self._log_fn(
            f"[SENTINEL MQTT PUB:{self.settings.client_id}] Connected to {self.settings.host}:{self.settings.port}."
        )

    def _on_disconnect(self, client: Any, userdata: Any, disconnect_flags: Any, reason_code: Any, properties: Any) -> None:
        self._connected = False
        self._connected_event.clear()
        rc_val = getattr(reason_code, "value", reason_code)
        if rc_val != 0:
            self._log_throttled(
                f"[SENTINEL MQTT PUB:{self.settings.client_id}] Disconnected from broker (code: {reason_code}). Reconnecting..."
            )

    def _on_publish(self, client: Any, userdata: Any, mid: int, reason_code: Any, properties: Any) -> None:
        with self._lock:
            event = self._pending_events.pop(mid, None)
            if event is not None:
                event.set()

    def connect(self) -> bool:
        """Connect to the broker once and start a single network loop thread."""
        if self._client is None:
            client = self._client_factory(self.settings)
            if self.settings.username is not None:
                client.username_pw_set(self.settings.username, self.settings.password)
            client.reconnect_delay_set(
                min_delay=self.settings.reconnect_min_delay,
                max_delay=self.settings.reconnect_max_delay,
            )
            client.max_queued_messages_set(self.settings.max_queue_size)
            client.on_connect = self._on_connect
            client.on_disconnect = self._on_disconnect
            client.on_publish = self._on_publish
            self._client = client

        if self._connected:
            return True

        self._connected_event.clear()
        try:
            self._client.connect(
                self.settings.host,
                self.settings.port,
                keepalive=self.settings.keepalive,
            )
        except OSError as exc:
            self._connected = False
            self._log_throttled(
                f"[SENTINEL MQTT PUB:{self.settings.client_id}] Broker unavailable at {self.settings.host}:{self.settings.port}: {exc}"
            )
            return False

        if not self._loop_started:
            self._client.loop_start()
            self._loop_started = True

        if not self._connected_event.wait(timeout=self.settings.connect_timeout):
            self._log_throttled(
                f"[SENTINEL MQTT PUB:{self.settings.client_id}] Timed out waiting for broker acknowledgement ({self.settings.connect_timeout}s)."
            )
            return False
        return self._connected

    def publish(self, message: dict[str, Any], *, topic_override: Optional[str] = None) -> PublishResult:
        """Publish one telemetry message (QoS 1, retain=False) and wait for PUBACK."""
        device_id = message.get("device_id", "")

        # Enforce strict per-device identity binding when configured
        if self.settings.bound_device_id is not None and device_id != self.settings.bound_device_id:
            self.failed_count += 1
            return PublishResult(
                queued=False,
                acknowledged=False,
                topic=topic_override or "",
                error=(
                    f"Identity mismatch: publisher bound to '{self.settings.bound_device_id}' "
                    f"cannot publish for '{device_id}'."
                ),
            )

        try:
            topic = topic_override if topic_override is not None else build_telemetry_topic(device_id)
            payload = json.dumps(message, separators=(",", ":"), allow_nan=False)
        except (TypeError, ValueError) as exc:
            self.failed_count += 1
            return PublishResult(
                queued=False,
                acknowledged=False,
                topic="",
                error=f"Invalid telemetry payload: {exc}",
            )

        if len(payload.encode("utf-8")) > self.settings.max_payload_bytes:
            self.failed_count += 1
            return PublishResult(
                queued=False,
                acknowledged=False,
                topic=topic,
                error="Payload exceeds maximum configured size limit.",
            )

        if not self._connected or self._client is None:
            self.failed_count += 1
            self._log_throttled(
                f"[SENTINEL MQTT PUB:{self.settings.client_id}] Not connected to broker — message not published."
            )
            return PublishResult(
                queued=False,
                acknowledged=False,
                topic=topic,
                error="Broker not connected.",
            )

        with self._lock:
            if len(self._pending_events) >= self.settings.max_queue_size:
                self.failed_count += 1
                return PublishResult(
                    queued=False,
                    acknowledged=False,
                    topic=topic,
                    error="Publish queue is full; dropping message to prevent unbounded memory growth.",
                )

        ack_event = threading.Event()
        info = self._client.publish(
            topic,
            payload=payload,
            qos=self.settings.qos,
            retain=False,
        )

        rc = getattr(info, "rc", 0)
        if rc != 0:
            self.failed_count += 1
            return PublishResult(
                queued=False,
                acknowledged=False,
                topic=topic,
                error=f"MQTT publish rejected locally (code: {rc}).",
            )

        mid = getattr(info, "mid", None)
        with self._lock:
            self.queued_count += 1
            if mid is not None:
                self._pending_events[mid] = ack_event
                self._recent_mids.append(mid)

        acknowledged = ack_event.wait(timeout=self.settings.publish_timeout)
        if acknowledged:
            with self._lock:
                self.acknowledged_count += 1
            return PublishResult(queued=True, acknowledged=True, topic=topic, mid=mid)

        with self._lock:
            self._pending_events.pop(mid, None)
            self.failed_count += 1
        return PublishResult(
            queued=True,
            acknowledged=False,
            topic=topic,
            mid=mid,
            error="Timed out waiting for broker PUBACK.",
        )

    def disconnect(self) -> None:
        """Gracefully disconnect and stop the single network loop thread."""
        with self._lock:
            for ev in self._pending_events.values():
                ev.set()
            self._pending_events.clear()

        if self._client is not None:
            try:
                self._client.disconnect()
            except OSError:
                pass
            if self._loop_started:
                self._client.loop_stop()
                self._loop_started = False
        self._connected = False
        self._connected_event.clear()
        self._auth_failed = False

    def stats(self) -> dict[str, int]:
        return {
            "queued": self.queued_count,
            "acknowledged": self.acknowledged_count,
            "failed": self.failed_count,
        }


class DeviceMqttPublisherRouter:
    """Routes each device's telemetry through its OWN authenticated MqttPublisher.

    Guarantees:
      - Unknown devices without individual credentials are rejected immediately.
      - Each device connects with a unique client_id, username, and password.
      - One device can never accidentally publish on another device's connection.
    """

    def __init__(
        self,
        publishers: dict[str, MqttPublisher],
        *,
        log_fn: Callable[[str], None] = print,
    ) -> None:
        self._publishers = dict(publishers)
        self._log_fn = log_fn
        self.rejected_unknown = 0

    def connect_all(self) -> tuple[list[str], list[str]]:
        """Connect every configured device publisher. Returns (connected, failed)."""
        connected: list[str] = []
        failed: list[str] = []
        for dev_id, pub in self._publishers.items():
            if pub.connect():
                connected.append(dev_id)
            else:
                failed.append(dev_id)
        return connected, failed

    def publish(self, message: dict[str, Any]) -> PublishResult:
        device_id = message.get("device_id", "")
        pub = self._publishers.get(device_id)
        if pub is None:
            self.rejected_unknown += 1
            self._log_fn(
                f"[SENTINEL MQTT] Rejected telemetry from unauthenticated/unknown device '{device_id}'."
            )
            return PublishResult(
                queued=False,
                acknowledged=False,
                topic="",
                error=f"No authenticated MQTT publisher configured for device '{device_id}'.",
            )
        return pub.publish(message)

    def disconnect_all(self) -> None:
        for pub in self._publishers.values():
            pub.disconnect()

    def stats(self) -> dict[str, Any]:
        totals = {"queued": 0, "acknowledged": 0, "failed": 0, "rejected_unknown": self.rejected_unknown}
        per_device: dict[str, dict[str, int]] = {}
        for dev_id, pub in self._publishers.items():
            st = pub.stats()
            per_device[dev_id] = st
            totals["queued"] += st["queued"]
            totals["acknowledged"] += st["acknowledged"]
            totals["failed"] += st["failed"]
        totals["devices"] = per_device  # type: ignore[assignment]
        return totals
