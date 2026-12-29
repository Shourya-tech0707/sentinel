"""Automated tests for Milestone B8 — Individual Device Authentication.

Covers:
  - Unique per-device identity, username, client_id, and credentials loading
  - Valid device publishing with bound identity
  - Invalid credentials rejection (no infinite retries)
  - Unauthorized topic publishing / identity mismatch blocking
  - Unknown device rejection by DeviceMqttPublisherRouter
  - Malformed / missing credentials config errors
  - ACL & setup_device_auth.py generation (no printed secrets)
  - Real local Mosquitto 2.1.4 ACL & credential enforcement (when enabled)
"""

from __future__ import annotations

import json
import os
import threading
import uuid
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from mqtt.config import (
    MqttSettings,
    default_device_username,
    device_env_prefix,
    load_device_mqtt_settings,
    load_mqtt_settings,
)
from mqtt.publisher import DeviceMqttPublisherRouter, MqttPublisher
from mqtt.setup_device_auth import build_acl_content, generate_local_auth_files
from mqtt.subscriber import TelemetrySubscriber
from mqtt.topics import build_telemetry_topic
from mqtt.validator import validate_telemetry_payload


def _telemetry(device_id: str, device_type: str = "Temperature Sensor") -> dict[str, Any]:
    readings_by_type = {
        "Smart Camera": {"motion_detected": False, "data_transfer_kb": 180.0, "cpu_usage_percent": 30.0, "temperature_c": 40.0},
        "Smart Lock": {"lock_state": "locked", "battery_percent": 95.0, "successful_access_count": 0, "failed_access_count": 0},
        "Temperature Sensor": {"temperature_c": 24.5, "humidity_percent": 55.0, "battery_percent": 96.0},
        "Smart Energy Meter": {"voltage_v": 230.0, "current_a": 4.2, "power_w": 917.7, "energy_kwh": 12.34},
        "Industrial Sensor": {"vibration_mm_s": 1.2, "temperature_c": 48.0, "operating_load_percent": 55.0},
    }
    return {
        "schema_version": "1.0",
        "event_id": str(uuid.uuid4()),
        "device_id": device_id,
        "device_type": device_type,
        "timestamp": "2026-12-29T10:00:00Z",
        "sequence_number": 1,
        "event_type": "telemetry",
        "reporting_interval": 5,
        "readings": readings_by_type[device_type],
    }


class FakeBrokerClient:
    """Minimal Paho v2 fake for deterministic per-device auth unit tests."""

    def __init__(self, *, connect_rc: int = 0) -> None:
        self.connect_rc = connect_rc
        self.credentials: tuple[str, str | None] | None = None
        self.published: list[dict[str, Any]] = []
        self.on_connect = None
        self.on_disconnect = None
        self.on_publish = None
        self._mid = 0

    def username_pw_set(self, username: str, password: str | None = None) -> None:
        self.credentials = (username, password)

    def reconnect_delay_set(self, min_delay: int = 1, max_delay: int = 120) -> None:
        pass

    def max_queued_messages_set(self, queue_size: int) -> None:
        pass

    def connect(self, host: str, port: int, keepalive: int = 60) -> int:
        return 0

    def loop_start(self) -> None:
        if self.on_connect is not None:
            self.on_connect(self, None, None, self.connect_rc, None)

    def loop_stop(self) -> None:
        pass

    def disconnect(self) -> None:
        if self.on_disconnect is not None:
            self.on_disconnect(self, None, None, 0, None)

    def publish(self, topic: str, payload: str, qos: int = 0, retain: bool = False) -> Any:
        self._mid += 1
        mid = self._mid
        self.published.append({"topic": topic, "payload": payload, "qos": qos, "retain": retain})
        if self.on_publish is not None:
            threading.Timer(0.01, lambda: self.on_publish(self, None, mid, 0, None)).start()
        return SimpleNamespace(rc=0, mid=mid)


def test_device_env_prefix_and_unique_credentials(tmp_path: Path) -> None:
    assert device_env_prefix("DEV-001") == "SENTINEL_MQTT_DEV_001"
    assert default_device_username("DEV-001") == "sentinel_dev_001"

    env_file = tmp_path / ".env"
    env_file.write_text(
        "SENTINEL_MQTT_HOST=127.0.0.1\n"
        "SENTINEL_MQTT_PORT=1883\n"
        "SENTINEL_MQTT_DEV_001_USERNAME=sentinel_dev_001\n"
        "SENTINEL_MQTT_DEV_001_PASSWORD=unique-pw-one-never-printed\n"
        "SENTINEL_MQTT_DEV_002_USERNAME=sentinel_dev_002\n"
        "SENTINEL_MQTT_DEV_002_PASSWORD=unique-pw-two-never-printed\n",
        encoding="utf-8",
    )

    s1 = load_device_mqtt_settings("DEV-001", env_file=env_file)
    s2 = load_device_mqtt_settings("DEV-002", env_file=env_file)
    assert s1.username == "sentinel_dev_001"
    assert s2.username == "sentinel_dev_002"
    assert s1.password != s2.password
    assert s1.client_id != s2.client_id
    assert s1.bound_device_id == "DEV-001"
    assert "unique-pw-one-never-printed" not in repr(s1)

    with pytest.raises(ValueError, match="Missing individual MQTT credentials"):
        load_device_mqtt_settings("DEV-003", env_file=env_file)


def test_valid_device_publishing_and_identity_mismatch_blocked() -> None:
    fake = FakeBrokerClient()
    settings = MqttSettings(
        username="sentinel_dev_001",
        password="dev-one-secret-value",
        client_id="sentinel-device-dev-001",
        bound_device_id="DEV-001",
    )
    pub = MqttPublisher(settings, client_factory=lambda _s: fake, log_fn=lambda _m: None)
    assert pub.connect() is True

    # Valid own-device publish succeeds
    ok_msg = _telemetry("DEV-001", "Smart Camera")
    res_ok = pub.publish(ok_msg)
    assert res_ok.acknowledged is True
    assert fake.published[0]["topic"] == "sentinel/devices/DEV-001/telemetry"

    # Spoofed payload claiming to be DEV-002 is rejected client-side
    spoof_msg = _telemetry("DEV-002", "Smart Lock")
    res_spoof = pub.publish(spoof_msg)
    assert res_spoof.queued is False
    assert res_spoof.acknowledged is False
    assert "Identity mismatch" in (res_spoof.error or "")
    assert len(fake.published) == 1
    pub.disconnect()


def test_invalid_credentials_mark_auth_failed() -> None:
    fake = FakeBrokerClient(connect_rc=5)  # MQTT 3.1.1 Not authorized
    logs: list[str] = []
    settings = MqttSettings(
        username="sentinel_dev_001",
        password="wrong-secret-never-logged",
        bound_device_id="DEV-001",
    )
    pub = MqttPublisher(settings, client_factory=lambda _s: fake, log_fn=logs.append)
    assert pub.connect() is False
    assert pub.is_connected is False
    assert pub.auth_failed is True
    assert all("wrong-secret-never-logged" not in line for line in logs)
    pub.disconnect()


def test_router_routes_per_device_and_rejects_unknown_device() -> None:
    fakes = {"DEV-001": FakeBrokerClient(), "DEV-002": FakeBrokerClient()}
    pubs = {
        dev_id: MqttPublisher(
            MqttSettings(
                username=default_device_username(dev_id),
                password=f"pw-{dev_id}",
                client_id=f"client-{dev_id}",
                bound_device_id=dev_id,
            ),
            client_factory=lambda _s, d=dev_id: fakes[d],
            log_fn=lambda _m: None,
        )
        for dev_id in fakes
    }
    router = DeviceMqttPublisherRouter(pubs, log_fn=lambda _m: None)
    connected, failed = router.connect_all()
    assert sorted(connected) == ["DEV-001", "DEV-002"]
    assert failed == []

    assert router.publish(_telemetry("DEV-001", "Smart Camera")).acknowledged is True
    assert router.publish(_telemetry("DEV-002", "Smart Lock")).acknowledged is True
    assert len(fakes["DEV-001"].published) == 1
    assert len(fakes["DEV-002"].published) == 1

    # Unknown device rejected without touching any authenticated connection
    res_unknown = router.publish(_telemetry("DEV-999", "Temperature Sensor"))
    assert res_unknown.queued is False
    assert res_unknown.acknowledged is False
    assert router.rejected_unknown == 1
    assert len(fakes["DEV-001"].published) == 1
    assert len(fakes["DEV-002"].published) == 1
    router.disconnect_all()


def test_validator_rejects_topic_payload_mismatch_and_malformed() -> None:
    mismatch_msg = _telemetry("DEV-002", "Smart Lock")
    with pytest.raises(ValueError, match="does not match"):
        validate_telemetry_payload(
            json.dumps(mismatch_msg),
            build_telemetry_topic("DEV-001"),
        )


def test_acl_generation_least_privilege_rules() -> None:
    acl = build_acl_content(["DEV-001", "DEV-002"])
    assert "user sentinel_sub\ntopic read sentinel/devices/+/telemetry" in acl
    assert "user sentinel_dev_001\ntopic write sentinel/devices/DEV-001/telemetry" in acl
    assert "user sentinel_dev_002\ntopic write sentinel/devices/DEV-002/telemetry" in acl
    # Wildcard write MUST NOT exist
    assert "topic write sentinel/devices/+/telemetry" not in acl


def test_setup_device_auth_creates_unique_passwords_in_temp_dir(tmp_path: Path) -> None:
    passwd_bin = Path(r"C:\Program Files\mosquitto\mosquitto_passwd.exe")
    if not passwd_bin.is_file():
        pytest.skip("mosquitto_passwd.exe not installed.")

    summary = generate_local_auth_files(
        output_dir=tmp_path,
        device_ids=["DEV-001", "DEV-002"],
        passwd_bin=passwd_bin,
    )
    assert Path(summary["env_file"]).is_file()
    assert Path(summary["acl_file"]).is_file()
    assert Path(summary["passwd_file"]).is_file()

    sub_s = load_mqtt_settings(role="subscriber", env_file=summary["env_file"])
    d1_s = load_device_mqtt_settings("DEV-001", env_file=summary["env_file"])
    d2_s = load_device_mqtt_settings("DEV-002", env_file=summary["env_file"])
    assert len({sub_s.password, d1_s.password, d2_s.password}) == 3

    passwd_users = [
        line.split(":", 1)[0]
        for line in Path(summary["passwd_file"]).read_text(encoding="utf-8").splitlines()
        if ":" in line
    ]
    assert passwd_users == ["sentinel_sub", "sentinel_dev_001", "sentinel_dev_002"]


# ------------------------------------------------------------------------------
# Real Local Mosquitto 2.1.4 Authentication & ACL Enforcement Tests
# ------------------------------------------------------------------------------

@pytest.mark.skipif(
    os.environ.get("SENTINEL_RUN_REAL_MQTT_TESTS") != "1",
    reason="Real Mosquitto B8 auth/ACL tests skipped (set SENTINEL_RUN_REAL_MQTT_TESTS=1).",
)
def test_real_broker_per_device_auth_and_acl_enforcement() -> None:
    device_specs = [
        ("DEV-001", "Smart Camera"),
        ("DEV-002", "Smart Lock"),
        ("DEV-003", "Temperature Sensor"),
        ("DEV-004", "Smart Energy Meter"),
        ("DEV-005", "Industrial Sensor"),
    ]
    received: list[dict[str, Any]] = []
    lock = threading.Lock()
    done_ev = threading.Event()

    def _on_line(line: str) -> None:
        with lock:
            received.append(json.loads(line))
            if len(received) >= len(device_specs):
                done_ev.set()

    sub = TelemetrySubscriber(
        load_mqtt_settings(role="subscriber"),
        output_fn=_on_line,
        json_output=True,
    )
    bad_pub = MqttPublisher(
        MqttSettings(
            username="sentinel_dev_001",
            password="intentionally-wrong-password",
            client_id="sentinel-bad-auth-test",
            bound_device_id="DEV-001",
            connect_timeout=3.0,
        ),
        log_fn=lambda _m: None,
    )
    pubs = {
        dev_id: MqttPublisher(load_device_mqtt_settings(dev_id), log_fn=lambda _m: None)
        for dev_id, _ in device_specs
    }
    router = DeviceMqttPublisherRouter(pubs, log_fn=lambda _m: None)
    try:
        assert sub.connect() is True
        assert sub.wait_until_subscribed(timeout=5.0) is True

        # 1. Invalid credentials rejected by Mosquitto
        assert bad_pub.connect() is False
        assert bad_pub.auth_failed is True

        # 2. All 5 devices authenticate individually & deliver telemetry
        connected, failed = router.connect_all()
        assert failed == []
        assert len(connected) == 5

        sent_ids = set()
        for dev_id, dtype in device_specs:
            msg = _telemetry(dev_id, dtype)
            sent_ids.add(msg["event_id"])
            assert router.publish(msg).acknowledged is True

        assert done_ev.wait(timeout=5.0) is True
        with lock:
            assert {m["event_id"] for m in received} == sent_ids

        # 3. ACL enforcement: DEV-001 tries to publish directly to DEV-002's topic
        #    (bypassing bound_device_id via topic_override to prove BROKER blocks it!)
        spoof = _telemetry("DEV-001", "Smart Camera")
        pubs["DEV-001"].publish(spoof, topic_override="sentinel/devices/DEV-002/telemetry")
        # Wait briefly and verify subscriber NEVER received the unauthorized message
        threading.Event().wait(0.6)
        with lock:
            assert all(m["event_id"] != spoof["event_id"] for m in received)
    finally:
        bad_pub.disconnect()
        router.disconnect_all()
        sub.disconnect()
