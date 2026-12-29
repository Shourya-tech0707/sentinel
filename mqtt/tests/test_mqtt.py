"""Automated tests for SENTINEL MQTT infrastructure (Milestone 7.1).

Mocked unit tests run cleanly WITHOUT a real Mosquitto broker.
Real-broker integration tests are clearly separated and skipped unless
SENTINEL_RUN_REAL_MQTT_TESTS=1 is explicitly set.
"""

from __future__ import annotations

import json
import os
import threading
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any

import pytest

from iot_simulator.config import default_device_configs
from iot_simulator.devices import TemperatureSensor
from iot_simulator.main import SimulatorManager
from mqtt.config import MqttSettings, load_device_mqtt_settings, load_mqtt_settings
from mqtt.publisher import MqttPublisher
from mqtt.subscriber import TelemetrySubscriber
from mqtt.topics import (
    TELEMETRY_SUBSCRIBE_TOPIC,
    build_telemetry_topic,
    parse_telemetry_topic,
    validate_topic_device_id,
)
from mqtt.validator import EventDeduplicator, validate_telemetry_payload


def _sample_message(device_id: str = "DEV-003", **overrides: Any) -> dict[str, Any]:
    msg: dict[str, Any] = {
        "schema_version": "1.0",
        "event_id": str(uuid.uuid4()),
        "device_id": device_id,
        "device_type": "Temperature Sensor",
        "timestamp": "2026-12-28T12:00:00Z",
        "sequence_number": 1,
        "event_type": "telemetry",
        "reporting_interval": 5,
        "readings": {
            "temperature_c": 26.4,
            "humidity_percent": 58.0,
            "battery_percent": 94.0,
        },
    }
    msg.update(overrides)
    return msg


class FakeMqttClient:
    """Lightweight Paho MQTT v2 client substitute for deterministic unit tests."""

    def __init__(self, *, fail_connect: bool = False, auto_ack: bool = True, refuse_rc: int = 0) -> None:
        self.fail_connect = fail_connect
        self.auto_ack = auto_ack
        self.refuse_rc = refuse_rc
        self.connected = False
        self.loop_starts = 0
        self.loop_stops = 0
        self.disconnects = 0
        self.subscriptions: list[tuple[str, int]] = []
        self.published: list[dict[str, Any]] = []
        self.credentials: tuple[str, str | None] | None = None
        self.on_connect = None
        self.on_disconnect = None
        self.on_publish = None
        self.on_message = None
        self._mid = 0

    def username_pw_set(self, username: str, password: str | None = None) -> None:
        self.credentials = (username, password)

    def reconnect_delay_set(self, min_delay: int = 1, max_delay: int = 120) -> None:
        self.reconnect_range = (min_delay, max_delay)

    def max_queued_messages_set(self, queue_size: int) -> None:
        self.max_queue = queue_size

    def connect(self, host: str, port: int, keepalive: int = 60) -> int:
        if self.fail_connect:
            raise OSError("Connection refused")
        self.connected = True
        return 0

    def loop_start(self) -> None:
        self.loop_starts += 1
        if self.on_connect is not None:
            self.on_connect(self, None, None, self.refuse_rc, None)

    def loop_stop(self) -> None:
        self.loop_stops += 1

    def disconnect(self) -> None:
        self.connected = False
        self.disconnects += 1
        if self.on_disconnect is not None:
            self.on_disconnect(self, None, None, 0, None)

    def subscribe(self, topic: str, qos: int = 0) -> tuple[int, int]:
        self.subscriptions.append((topic, qos))
        return (0, 1)

    def publish(self, topic: str, payload: str, qos: int = 0, retain: bool = False) -> Any:
        self._mid += 1
        mid = self._mid
        self.published.append({"topic": topic, "payload": payload, "qos": qos, "retain": retain, "mid": mid})
        if self.auto_ack and self.on_publish is not None:
            threading.Timer(0.01, lambda: self.on_publish(self, None, mid, 0, None)).start()
        return SimpleNamespace(rc=0, mid=mid)


# 1–4. Topic generation, parsing, invalid IDs & invalid topics
def test_topic_generation_and_parsing() -> None:
    topic = build_telemetry_topic("DEV-003")
    assert topic == "sentinel/devices/DEV-003/telemetry"
    assert parse_telemetry_topic(topic) == "DEV-003"
    assert TELEMETRY_SUBSCRIBE_TOPIC == "sentinel/devices/+/telemetry"


@pytest.mark.parametrize(
    "bad_id",
    ["", " DEV-001", "DEV 001", "DEV/001", "DEV+001", "DEV#001", "user@example.com", "A" * 33],
)
def test_invalid_device_ids_rejected(bad_id: str) -> None:
    with pytest.raises(ValueError):
        validate_topic_device_id(bad_id)


@pytest.mark.parametrize(
    "bad_topic",
    [
        "",
        "sentinel/devices/+/telemetry",
        "sentinel/devices/#/telemetry",
        "sentinel/devices/DEV-001/status",
        "other/devices/DEV-001/telemetry",
        "sentinel/devices/DEV-001/telemetry/extra",
        "sentinel/devices/user@example.com/telemetry",
    ],
)
def test_invalid_topics_rejected(bad_topic: str) -> None:
    with pytest.raises(ValueError):
        parse_telemetry_topic(bad_topic)


# 5–14. Payload validation (including valid abnormal readings accepted!)
def test_valid_telemetry_and_abnormal_readings_accepted() -> None:
    normal = _sample_message()
    parsed = validate_telemetry_payload(json.dumps(normal), build_telemetry_topic("DEV-003"))
    assert parsed == normal

    # Unusual spike must STILL be accepted structurally for future anomaly detection
    unusual = _sample_message(
        readings={"temperature_c": 99.5, "humidity_percent": 98.0, "battery_percent": 2.0}
    )
    parsed_unusual = validate_telemetry_payload(json.dumps(unusual), build_telemetry_topic("DEV-003"))
    assert parsed_unusual["readings"]["temperature_c"] == 99.5


def test_validation_rejects_malformed_payloads() -> None:
    topic = build_telemetry_topic("DEV-003")

    # Invalid JSON
    with pytest.raises(ValueError, match="Malformed JSON"):
        validate_telemetry_payload("{broken", topic)

    # Missing field
    missing = _sample_message()
    del missing["sequence_number"]
    with pytest.raises(ValueError, match="Missing required"):
        validate_telemetry_payload(json.dumps(missing), topic)

    # Invalid timestamp (missing UTC)
    with pytest.raises(ValueError, match="UTC"):
        validate_telemetry_payload(
            json.dumps(_sample_message(timestamp="2026-12-28T12:00:00")), topic
        )

    # Device ID mismatch
    with pytest.raises(ValueError, match="does not match"):
        validate_telemetry_payload(json.dumps(_sample_message(device_id="DEV-999")), topic)

    # Unsupported device type
    with pytest.raises(ValueError, match="Unsupported device_type"):
        validate_telemetry_payload(
            json.dumps(_sample_message(device_type="Toaster")), topic
        )

    # Invalid measurement type
    with pytest.raises(ValueError, match="finite number"):
        validate_telemetry_payload(
            json.dumps(
                _sample_message(
                    readings={"temperature_c": "hot", "humidity_percent": 50, "battery_percent": 90}
                )
            ),
            topic,
        )

    # Non-finite JSON constant
    raw_nan = json.dumps(_sample_message()).replace("26.4", "NaN")
    with pytest.raises(ValueError, match="Non-finite"):
        validate_telemetry_payload(raw_nan, topic)

    # Oversized payload rejected before JSON parsing
    with pytest.raises(ValueError, match="maximum size"):
        validate_telemetry_payload(b"{" + b" " * 10000 + b"}", topic, max_payload_bytes=512)

    # Forbidden credential / anomaly label fields rejected
    with pytest.raises(ValueError, match="Unexpected field"):
        validate_telemetry_payload(
            json.dumps(_sample_message(password="secret", is_anomaly=True)), topic
        )


# 15–16. Bounded QoS 1 deduplication
def test_bounded_event_deduplication() -> None:
    dedup = EventDeduplicator(max_size=3)
    assert dedup.is_duplicate_and_record("e1") is False
    assert dedup.is_duplicate_and_record("e1") is True
    assert dedup.is_duplicate_and_record("e2") is False
    assert dedup.is_duplicate_and_record("e3") is False
    assert dedup.is_duplicate_and_record("e4") is False
    assert len(dedup) == 3
    # Oldest evicted, so e1 is no longer retained
    assert dedup.is_duplicate_and_record("e1") is False


# 17–20. Publisher connection, ack tracking, unavailable broker, unconfirmed publish, shutdown
def test_publisher_connect_ack_and_shutdown() -> None:
    fake = FakeMqttClient()
    logs: list[str] = []
    settings = MqttSettings(username="pub_user", password="secret-value-not-logged")
    pub = MqttPublisher(settings, client_factory=lambda _s: fake, log_fn=logs.append)

    assert "secret-value-not-logged" not in repr(settings)
    assert pub.connect() is True
    assert pub.is_connected is True
    assert fake.loop_starts == 1
    assert fake.credentials == ("pub_user", "secret-value-not-logged")

    msg = _sample_message()
    res = pub.publish(msg)
    assert res.queued is True
    assert res.acknowledged is True
    assert fake.published[0]["qos"] == 1
    assert fake.published[0]["retain"] is False
    assert all("secret-value-not-logged" not in line for line in logs)

    pub.disconnect()
    assert fake.disconnects == 1
    assert fake.loop_stops == 1
    assert pub.is_connected is False


def test_publisher_handles_broker_unavailable_and_timeout() -> None:
    # Unavailable broker
    down_pub = MqttPublisher(
        MqttSettings(),
        client_factory=lambda _s: FakeMqttClient(fail_connect=True),
        log_fn=lambda _m: None,
    )
    assert down_pub.connect() is False
    assert down_pub.is_connected is False
    res_down = down_pub.publish(_sample_message())
    assert res_down.queued is False
    assert res_down.acknowledged is False

    # Queued without PUBACK -> never falsely reported as acknowledged
    no_ack = MqttPublisher(
        MqttSettings(publish_timeout=0.05),
        client_factory=lambda _s: FakeMqttClient(auto_ack=False),
        log_fn=lambda _m: None,
    )
    assert no_ack.connect() is True
    res_timeout = no_ack.publish(_sample_message())
    assert res_timeout.queued is True
    assert res_timeout.acknowledged is False
    assert no_ack.failed_count == 1
    no_ack.disconnect()


# 18–19. Subscriber connect, resubscribe on reconnect, validation, duplicates, stats
def test_subscriber_connect_resubscribe_and_stats() -> None:
    fake = FakeMqttClient()
    lines: list[str] = []
    sub = TelemetrySubscriber(
        MqttSettings(username="sub_user", password="sub-secret-never-logged"),
        client_factory=lambda _s: fake,
        output_fn=lines.append,
        compact=True,
    )
    assert sub.connect() is True
    assert fake.subscriptions == [(TELEMETRY_SUBSCRIBE_TOPIC, 1)]

    # Simulate reconnect -> resubscribes cleanly
    fake.on_connect(fake, None, None, 0, None)
    assert len(fake.subscriptions) == 2

    msg = _sample_message()
    topic = build_telemetry_topic("DEV-003")
    raw = json.dumps(msg).encode("utf-8")

    # Accepted, duplicate, rejected
    assert sub.handle_raw_message(topic, raw) is not None
    assert sub.handle_raw_message(topic, raw) is None
    assert sub.handle_raw_message(topic, b"{bad") is None
    assert sub.stats() == {"accepted": 1, "rejected": 1, "duplicates": 1}
    assert all("sub-secret-never-logged" not in line for line in lines)

    sub.disconnect()
    assert fake.loop_stops == 1


# 21 & 24–25. Console-only compatibility, offline stops publishing, restored resumes
def test_simulator_mqtt_offline_and_restore() -> None:
    fake = FakeMqttClient()
    pub = MqttPublisher(MqttSettings(), client_factory=lambda _s: fake, log_fn=lambda _m: None)
    assert pub.connect() is True

    mgr = SimulatorManager(default_device_configs(base_seed=42), publisher=pub)
    mgr.start_device("DEV-003")
    assert mgr.emit_once("DEV-003", publish=True) is not None
    assert len(fake.published) == 1

    mgr.set_device_mode("DEV-003", "offline")
    assert mgr.emit_once("DEV-003", publish=True) is None
    assert len(fake.published) == 1

    mgr.restore_device_normal("DEV-003")
    assert mgr.emit_once("DEV-003", publish=True) is not None
    assert len(fake.published) == 2

    mgr.shutdown()
    pub.disconnect()


def test_load_mqtt_settings_from_env_file(tmp_path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "SENTINEL_MQTT_HOST=127.0.0.1\n"
        "SENTINEL_MQTT_PORT=1883\n"
        "SENTINEL_MQTT_PUB_USERNAME=sentinel_pub\n"
        "SENTINEL_MQTT_PUB_PASSWORD=local-temp-pass\n",
        encoding="utf-8",
    )
    settings = load_mqtt_settings(role="publisher", env_file=env_file)
    assert settings.host == "127.0.0.1"
    assert settings.port == 1883
    assert settings.username == "sentinel_pub"
    assert settings.password == "local-temp-pass"


# Clearly separated real-broker integration test (requires installed local Mosquitto)
@pytest.mark.skipif(
    os.environ.get("SENTINEL_RUN_REAL_MQTT_TESTS") != "1",
    reason="Real local Mosquitto broker test skipped (install Mosquitto and set SENTINEL_RUN_REAL_MQTT_TESTS=1).",
)
def test_real_local_broker_roundtrip() -> None:
    pub_settings = load_device_mqtt_settings("DEV-003")
    sub_settings = load_mqtt_settings(role="subscriber")
    received: list[dict[str, Any]] = []
    received_event = threading.Event()

    def _on_line(line: str) -> None:
        received.append(json.loads(line))
        received_event.set()

    sub = TelemetrySubscriber(
        sub_settings,
        output_fn=_on_line,
        json_output=True,
    )
    pub = MqttPublisher(pub_settings)
    try:
        assert sub.connect() is True
        assert sub.wait_until_subscribed(timeout=5.0) is True, (
            "Subscriber did not receive SUBACK from local Mosquitto broker."
        )
        assert pub.connect() is True

        sensor = TemperatureSensor("DEV-003", "Temp", seed=42)
        sensor.start()
        msg = sensor.generate_telemetry()
        assert msg is not None

        pub_result = pub.publish(msg)
        assert pub_result.acknowledged is True

        assert received_event.wait(timeout=5.0) is True, (
            "Subscriber did not receive the published telemetry message within 5s."
        )
        assert len(received) == 1
        got = received[0]
        assert got["event_id"] == msg["event_id"]
        assert got["device_id"] == msg["device_id"]
        assert got["device_type"] == msg["device_type"]
        assert got["readings"] == msg["readings"]
    finally:
        pub.disconnect()
        sub.disconnect()
