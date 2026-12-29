"""Automated pytest suite for the SENTINEL independent virtual IoT simulator.

All tests are fast and deterministic: controlled clocks and seeded RNGs are
used instead of real-time sleeps.
"""

from __future__ import annotations

import json
import math
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

import pytest

from iot_simulator.config import (
    DeviceConfig,
    default_device_configs,
    load_configs_from_json,
    validate_unique_device_ids,
)
from iot_simulator.devices import (
    BaseDevice,
    IndustrialSensor,
    SmartCamera,
    SmartEnergyMeter,
    SmartLock,
    TemperatureSensor,
)
from iot_simulator.main import SimulatorManager, main
from iot_simulator.telemetry import (
    FORBIDDEN_TELEMETRY_FIELDS,
    GroundTruthRecorder,
    serialize_telemetry,
    validate_readings,
)


class FakeClock:
    """Controlled UTC clock advancing deterministically without real sleeps."""

    def __init__(self, start: Optional[datetime] = None) -> None:
        self.current = start or datetime(2026, 12, 28, 12, 0, 0, tzinfo=timezone.utc)

    def __call__(self) -> datetime:
        ts = self.current
        self.current += timedelta(seconds=5)
        return ts

    def advance(self, seconds: float) -> None:
        self.current += timedelta(seconds=seconds)


def _assert_clean_schema(msg: dict, expected_id: str, expected_type: str, expected_seq: int) -> None:
    expected_keys = {
        "schema_version",
        "event_id",
        "device_id",
        "device_type",
        "timestamp",
        "sequence_number",
        "event_type",
        "reporting_interval",
        "readings",
    }
    assert set(msg.keys()) == expected_keys
    assert msg["schema_version"] == "1.0"
    assert msg["event_type"] == "telemetry"
    assert msg["device_id"] == expected_id
    assert msg["device_type"] == expected_type
    assert msg["sequence_number"] == expected_seq
    # Valid UUID4
    parsed_uuid = uuid.UUID(msg["event_id"])
    assert str(parsed_uuid) == msg["event_id"]
    # Valid ISO-8601 UTC timestamp
    assert msg["timestamp"].endswith("Z")
    dt = datetime.fromisoformat(msg["timestamp"].replace("Z", "+00:00"))
    assert dt.tzinfo == timezone.utc
    # Strictly forbidden anomaly / credential fields absent at top level and in readings
    assert FORBIDDEN_TELEMETRY_FIELDS.isdisjoint(msg.keys())
    assert FORBIDDEN_TELEMETRY_FIELDS.isdisjoint(msg["readings"].keys())
    # Strict JSON serializable with no NaN / Infinity
    encoded = serialize_telemetry(msg)
    decoded = json.loads(encoded)
    assert decoded == msg
    for val in msg["readings"].values():
        if isinstance(val, (int, float)) and not isinstance(val, bool):
            assert math.isfinite(val)


# 1. Base device initialization
def test_base_device_initialization() -> None:
    dev = BaseDevice("DEV-900", "Generic Test Node", device_type="Smart Camera", reporting_interval=10, seed=1)
    assert dev.device_id == "DEV-900"
    assert dev.device_name == "Generic Test Node"
    assert dev.device_type == "Smart Camera"
    assert dev.reporting_interval == 10
    assert dev.operational_status == "offline"
    assert dev.simulation_mode == "normal"
    assert dev.sequence_number == 0
    assert dev.generate_telemetry() is None
    with pytest.raises(NotImplementedError):
        dev.start()
        dev.generate_telemetry()


# 2. Smart Camera telemetry & abnormal/normal modes
def test_smart_camera_telemetry_and_modes() -> None:
    cam = SmartCamera("DEV-001", "Gate Cam", reporting_interval=5, seed=10, clock=FakeClock())
    cam.start()
    msg = cam.generate_telemetry()
    assert msg is not None
    _assert_clean_schema(msg, "DEV-001", "Smart Camera", 1)
    r = msg["readings"]
    assert isinstance(r["motion_detected"], bool)
    assert 120.0 <= r["data_transfer_kb"] <= 420.0
    assert 18.0 <= r["cpu_usage_percent"] <= 52.0
    assert 34.0 <= r["temperature_c"] <= 47.0

    cam.set_mode("abnormal")
    abn = cam.generate_telemetry()["readings"]
    assert 900.0 <= abn["data_transfer_kb"] <= 2200.0
    assert 78.0 <= abn["cpu_usage_percent"] <= 98.0

    cam.restore_normal()
    restored = cam.generate_telemetry()["readings"]
    assert 120.0 <= restored["data_transfer_kb"] <= 420.0
    assert 18.0 <= restored["cpu_usage_percent"] <= 52.0


# 3. Smart Lock telemetry & abnormal/normal modes
def test_smart_lock_telemetry_and_modes() -> None:
    lock = SmartLock("DEV-002", "Front Door", reporting_interval=5, seed=11, clock=FakeClock())
    lock.start()
    msg = lock.generate_telemetry()
    _assert_clean_schema(msg, "DEV-002", "Smart Lock", 1)
    r = msg["readings"]
    assert r["lock_state"] in ("locked", "unlocked")
    assert 0.0 <= r["battery_percent"] <= 100.0
    assert 0 <= r["failed_access_count"] <= 1

    lock.set_mode("abnormal")
    abn = lock.generate_telemetry()["readings"]
    assert abn["failed_access_count"] >= 4
    assert abn["lock_state"] in ("locked", "unlocked")

    lock.restore_normal()
    restored = lock.generate_telemetry()["readings"]
    assert 0 <= restored["failed_access_count"] <= 1


# 4. Temperature Sensor telemetry & abnormal/normal modes
def test_temperature_sensor_telemetry_and_modes() -> None:
    sensor = TemperatureSensor("DEV-003", "Rack Sensor", reporting_interval=5, seed=12, clock=FakeClock())
    sensor.start()
    msg = sensor.generate_telemetry()
    _assert_clean_schema(msg, "DEV-003", "Temperature Sensor", 1)
    r = msg["readings"]
    assert 20.0 <= r["temperature_c"] <= 29.5
    assert 42.0 <= r["humidity_percent"] <= 66.0
    assert 0.0 <= r["battery_percent"] <= 100.0

    sensor.set_mode("abnormal")
    abn = sensor.generate_telemetry()["readings"]
    assert 38.0 <= abn["temperature_c"] <= 58.0
    assert (15.0 <= abn["humidity_percent"] <= 28.0) or (82.0 <= abn["humidity_percent"] <= 96.0)

    sensor.restore_normal()
    restored = sensor.generate_telemetry()["readings"]
    assert 20.0 <= restored["temperature_c"] <= 29.5
    assert 42.0 <= restored["humidity_percent"] <= 66.0


# 5. Smart Energy Meter telemetry, math consistency & cumulative energy
def test_energy_meter_math_and_cumulative_energy() -> None:
    clock = FakeClock()
    meter = SmartEnergyMeter(
        "DEV-004",
        "Main Panel",
        reporting_interval=5,
        seed=13,
        clock=clock,
        initial_energy_kwh=10.0,
    )
    meter.start()
    m1 = meter.generate_telemetry()
    _assert_clean_schema(m1, "DEV-004", "Smart Energy Meter", 1)
    r1 = m1["readings"]
    assert math.isclose(r1["power_w"], round(r1["voltage_v"] * r1["current_a"] * 0.95, 2), abs_tol=0.05)
    assert r1["energy_kwh"] > 10.0

    # Advance clock by 3600 seconds (1 hour) so kWh increases cleanly by ~power_w / 1000
    clock.current = meter._last_timestamp + timedelta(seconds=3600)
    m2 = meter.generate_telemetry()
    r2 = m2["readings"]
    expected_delta = r2["power_w"] / 1000.0
    assert math.isclose(r2["energy_kwh"] - r1["energy_kwh"], expected_delta, abs_tol=0.005)

    meter.set_mode("abnormal")
    abn = meter.generate_telemetry()["readings"]
    assert abn["current_a"] >= 18.0
    assert abn["power_w"] > r2["power_w"]


# 6. Industrial Sensor telemetry & abnormal/normal modes
def test_industrial_sensor_telemetry_and_modes() -> None:
    ind = IndustrialSensor("DEV-005", "Press A", reporting_interval=5, seed=14, clock=FakeClock())
    ind.start()
    msg = ind.generate_telemetry()
    _assert_clean_schema(msg, "DEV-005", "Industrial Sensor", 1)
    r = msg["readings"]
    assert 0.4 <= r["vibration_mm_s"] <= 2.8
    assert 40.0 <= r["temperature_c"] <= 62.0
    assert 35.0 <= r["operating_load_percent"] <= 78.0

    ind.set_mode("abnormal")
    abn = ind.generate_telemetry()["readings"]
    assert 6.5 <= abn["vibration_mm_s"] <= 14.5
    assert 78.0 <= abn["temperature_c"] <= 105.0

    ind.restore_normal()
    restored = ind.generate_telemetry()["readings"]
    assert 0.4 <= restored["vibration_mm_s"] <= 2.8
    assert 40.0 <= restored["temperature_c"] <= 62.0


# 7–10. Unique event IDs, increasing sequence numbers, UTC timestamps
def test_sequence_numbers_and_unique_event_ids() -> None:
    clock = FakeClock()
    sensor = TemperatureSensor("DEV-003", "Sensor", seed=77, clock=clock)
    sensor.start()
    msgs = [sensor.generate_telemetry() for _ in range(10)]
    assert [m["sequence_number"] for m in msgs] == list(range(1, 11))
    assert len({m["event_id"] for m in msgs}) == 10
    assert len({m["timestamp"] for m in msgs}) == 10


# 11. Battery percentage boundaries never drop below 0 or exceed 100
def test_battery_percentage_boundaries() -> None:
    lock = SmartLock("DEV-002", "Lock", seed=5, clock=FakeClock())
    lock.start()
    lock._battery_percent = 0.05
    lock.set_mode("abnormal")
    for _ in range(10):
        r = lock.generate_telemetry()["readings"]
        assert 0.0 <= r["battery_percent"] <= 100.0

    temp = TemperatureSensor("DEV-003", "Temp", seed=5, clock=FakeClock())
    temp.start()
    temp._battery_percent = 0.02
    temp.set_mode("abnormal")
    for _ in range(10):
        r = temp.generate_telemetry()["readings"]
        assert 0.0 <= r["battery_percent"] <= 100.0


# 14. Offline mode stops telemetry
def test_offline_mode_stops_telemetry() -> None:
    cam = SmartCamera("DEV-001", "Cam", seed=2, clock=FakeClock())
    cam.start()
    assert cam.generate_telemetry() is not None
    cam.set_mode("offline")
    assert cam.operational_status == "offline"
    assert cam.generate_telemetry() is None
    cam.start()
    assert cam.simulation_mode == "normal"
    assert cam.generate_telemetry() is not None


# 15. Independent device behaviour & duplicate start guard
def test_independent_device_behaviour_and_duplicate_start() -> None:
    manager = SimulatorManager(default_device_configs(base_seed=20), clock=FakeClock())
    assert manager.start_device("DEV-001") is True
    assert manager.start_device("DEV-001") is False  # duplicate start blocked
    assert manager.start_device("DEV-003") is True

    manager.set_device_mode("DEV-001", "abnormal")
    m_cam = manager.emit_once("DEV-001", publish=False)
    m_tmp = manager.emit_once("DEV-003", publish=False)
    assert m_cam["readings"]["cpu_usage_percent"] >= 78.0
    assert 20.0 <= m_tmp["readings"]["temperature_c"] <= 29.5
    assert manager.get_device("DEV-002").operational_status == "offline"
    manager.shutdown()


# 16–18. Duplicate IDs, invalid intervals, invalid device types
def test_config_validation_rejects_bad_inputs(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="Duplicate device_id"):
        validate_unique_device_ids(
            [
                DeviceConfig("DEV-001", "A", "Smart Camera"),
                DeviceConfig("dev-001", "B", "Smart Lock"),
            ]
        )

    for bad_interval in (0, -5, 3601, "5", True):
        with pytest.raises(ValueError):
            DeviceConfig("DEV-001", "A", "Smart Camera", reporting_interval=bad_interval)  # type: ignore[arg-type]

    with pytest.raises(ValueError, match="Unsupported device_type"):
        DeviceConfig("DEV-001", "A", "Coffee Maker")

    cfg_file = tmp_path / "sim.json"
    cfg_file.write_text(
        json.dumps(
            {
                "devices": [
                    {
                        "device_id": "DEV-010",
                        "device_name": "Custom Temp",
                        "device_type": "Temperature Sensor",
                        "reporting_interval": 10,
                        "seed": 99,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    loaded = load_configs_from_json(cfg_file)
    assert len(loaded) == 1
    assert loaded[0].device_id == "DEV-010"


# 19. Reproducibility using random seeds
def test_reproducibility_with_same_seed() -> None:
    a = SmartCamera("DEV-001", "Cam A", seed=1234, clock=FakeClock())
    b = SmartCamera("DEV-001", "Cam B", seed=1234, clock=FakeClock())
    a.start()
    b.start()
    seq_a = [a.generate_telemetry()["readings"] for _ in range(5)]
    seq_b = [b.generate_telemetry()["readings"] for _ in range(5)]
    assert seq_a == seq_b


# 22–23. Validation rejects NaN, Infinity, forbidden anomaly/credential fields
def test_validate_readings_rejects_nan_inf_and_forbidden_fields() -> None:
    with pytest.raises(ValueError, match="finite"):
        validate_readings({"temperature_c": float("nan")})
    with pytest.raises(ValueError, match="finite"):
        validate_readings({"voltage_v": float("inf")})
    for bad in ("is_anomaly", "anomaly_score", "risk_level", "attack_type", "suspicious", "simulation_mode", "password", "pin"):
        with pytest.raises(ValueError, match="Forbidden field"):
            validate_readings({bad: 1})


# Optional ground-truth recorder stays separate from telemetry and disabled by default
def test_optional_ground_truth_recorder_separate_from_telemetry(tmp_path: Path) -> None:
    disabled = GroundTruthRecorder()
    assert disabled.enabled is False

    out = tmp_path / "truth.jsonl"
    rec = GroundTruthRecorder(out)
    mgr = SimulatorManager(default_device_configs(base_seed=5), ground_truth=rec, clock=FakeClock())
    mgr.start_device("DEV-003")
    mgr.set_device_mode("DEV-003", "abnormal")
    msg = mgr.emit_once("DEV-003", publish=False)
    assert "simulation_mode" not in msg
    assert "mode_label" not in msg

    lines = out.read_text(encoding="utf-8").strip().splitlines()
    assert len(lines) == 1
    entry = json.loads(lines[0])
    assert entry["event_id"] == msg["event_id"]
    assert entry["mode_label"] == "abnormal"
    mgr.shutdown()


# 24. Graceful simulator shutdown stops scheduler thread cleanly
def test_graceful_shutdown() -> None:
    mgr = SimulatorManager(default_device_configs(base_seed=9), clock=FakeClock())
    mgr.start_all()
    mgr.start_scheduler(publish_ticks=False, poll_seconds=0.02)
    mgr.shutdown()
    assert all(d.operational_status == "offline" for d in mgr.list_devices())
    assert mgr._worker is None


# 25. Fixed-count CLI execution outputs valid JSON and exits 0
def test_cli_fixed_count_json_output(capsys: pytest.CaptureFixture[str]) -> None:
    exit_code = main(["--device", "DEV-003", "--count", "3", "--seed", "42", "--json"])
    assert exit_code == 0
    captured = capsys.readouterr()
    lines = [line for line in captured.out.strip().splitlines() if line.strip()]
    assert len(lines) == 3
    for idx, line in enumerate(lines, start=1):
        parsed = json.loads(line)
        _assert_clean_schema(parsed, "DEV-003", "Temperature Sensor", idx)


# ==============================================================================
# Milestone 6.1 Regression Tests
# ==============================================================================

# 1 & 3. Offline -> normal restoration brings device online and preserves sequence
def test_offline_to_normal_restoration_and_sequence_continuity() -> None:
    mgr = SimulatorManager(default_device_configs(base_seed=42), clock=FakeClock())
    mgr.start_device("DEV-003")
    m1 = mgr.emit_once("DEV-003", publish=False)
    assert m1 is not None and m1["sequence_number"] == 1

    mgr.set_device_mode("DEV-003", "offline")
    assert mgr.get_device("DEV-003").operational_status == "offline"
    assert mgr.emit_once("DEV-003", publish=False) is None

    snap = mgr.restore_device_normal("DEV-003")
    assert snap["operational_status"] == "online"
    assert snap["simulation_mode"] == "normal"
    assert snap["sequence_number"] == 1

    m2 = mgr.emit_once("DEV-003", publish=False)
    assert m2 is not None and m2["sequence_number"] == 2
    assert 20.0 <= m2["readings"]["temperature_c"] <= 29.5
    mgr.shutdown()


# 2, 4 & 5. Automatic scheduler resumption, repeated restoration, unaffected devices
def test_scheduler_resumes_after_restore_without_duplicates() -> None:
    import time as _time

    configs = [
        DeviceConfig("DEV-001", "Cam", "Smart Camera", reporting_interval=1, seed=1),
        DeviceConfig("DEV-003", "Temp", "Temperature Sensor", reporting_interval=1, seed=2),
    ]
    mgr = SimulatorManager(configs, clock=FakeClock())
    mgr.start_all()
    mgr.start_scheduler(publish_ticks=False, poll_seconds=0.02)
    worker_ref = mgr._worker

    # Move DEV-003 offline; DEV-001 must remain online
    mgr.set_device_mode("DEV-003", "offline")
    assert mgr.get_device("DEV-001").operational_status == "online"
    assert "DEV-003" not in mgr._next_due

    # Repeated restoration must NOT spawn duplicate threads or lose DEV-001
    mgr.restore_device_normal("DEV-003")
    mgr.restore_device_normal("DEV-003")
    assert mgr._worker is worker_ref
    assert "DEV-003" in mgr._next_due
    assert mgr.get_device("DEV-003").operational_status == "online"

    # Force schedule due immediately without sleeping 1s
    mgr._next_due["DEV-003"] = _time.monotonic() - 0.1
    mgr._next_due["DEV-001"] = _time.monotonic() - 0.1
    deadline = _time.monotonic() + 0.5
    while _time.monotonic() < deadline:
        if (
            mgr.get_device("DEV-003").sequence_number >= 1
            and mgr.get_device("DEV-001").sequence_number >= 1
        ):
            break
        _time.sleep(0.02)

    assert mgr.get_device("DEV-003").sequence_number >= 1
    assert mgr.get_device("DEV-001").sequence_number >= 1
    mgr.shutdown()


# 6, 7 & 8. Fixed-count CLI energy & reading reproducibility + virtual timestamp spacing
def test_fixed_count_cli_deterministic_all_five_devices(capsys: pytest.CaptureFixture[str]) -> None:
    rc1 = main(["--count", "3", "--interval", "5", "--seed", "42", "--json"])
    out1 = [json.loads(line) for line in capsys.readouterr().out.strip().splitlines()]
    rc2 = main(["--count", "3", "--interval", "5", "--seed", "42", "--json"])
    out2 = [json.loads(line) for line in capsys.readouterr().out.strip().splitlines()]

    assert rc1 == 0 and rc2 == 0
    assert len(out1) == 15 and len(out2) == 15

    # Identical readings, cumulative energy, and virtual timestamps across runs; unique event IDs
    for m1, m2 in zip(out1, out2):
        assert m1["device_id"] == m2["device_id"]
        assert m1["sequence_number"] == m2["sequence_number"]
        assert m1["timestamp"] == m2["timestamp"]
        assert m1["readings"] == m2["readings"]
        assert m1["event_id"] != m2["event_id"]

    # DEV-004 (Energy Meter) timestamps advance strictly by 5 seconds
    meter_msgs = [m for m in out1 if m["device_id"] == "DEV-004"]
    assert [m["timestamp"] for m in meter_msgs] == [
        "2026-01-01T00:00:00Z",
        "2026-01-01T00:00:05Z",
        "2026-01-01T00:00:10Z",
    ]
    energies = [m["readings"]["energy_kwh"] for m in meter_msgs]
    assert energies[0] < energies[1] < energies[2]


# 9 & 10. Known elapsed energy math & offline downtime NOT counted as energy consumption
def test_offline_downtime_not_counted_as_energy() -> None:
    current = [datetime(2026, 6, 1, 10, 0, 0, tzinfo=timezone.utc)]
    meter = SmartEnergyMeter(
        "DEV-004",
        "Panel",
        reporting_interval=5,
        seed=55,
        clock=lambda: current[0],
        initial_energy_kwh=0.0,
    )
    meter.start()
    m1 = meter.generate_telemetry()
    e1 = m1["readings"]["energy_kwh"]
    expected_first = round((m1["readings"]["power_w"] * 5.0) / 3_600_000.0, 6)
    assert math.isclose(e1, expected_first, abs_tol=1e-6)

    # Go offline for 10 simulated hours, then restore normal
    meter.set_mode("offline")
    current[0] += timedelta(hours=10)
    assert meter.generate_telemetry() is None

    meter.restore_normal()
    m2 = meter.generate_telemetry()
    # Must add ONLY one reporting_interval (5s), NOT 10 hours!
    delta_kwh = m2["readings"]["energy_kwh"] - e1
    expected_second = (m2["readings"]["power_w"] * 5.0) / 3_600_000.0
    assert math.isclose(delta_kwh, expected_second, abs_tol=1e-5)
    assert delta_kwh < 0.01  # 10 hours would have been ~10 kWh!


# 11. Malformed config files produce readable ValueError messages
def test_malformed_and_invalid_configs_produce_readable_errors(tmp_path: Path) -> None:
    bad_json = tmp_path / "broken.json"
    bad_json.write_text("{not valid json", encoding="utf-8")
    with pytest.raises(ValueError, match="Malformed JSON"):
        load_configs_from_json(bad_json)

    missing_field = tmp_path / "missing.json"
    missing_field.write_text(
        json.dumps({"devices": [{"device_id": "DEV-001", "device_name": "Cam"}]}),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="missing required field 'device_type'"):
        load_configs_from_json(missing_field)

    bad_seed = tmp_path / "bad_seed.json"
    bad_seed.write_text(
        json.dumps(
            {
                "devices": [
                    {
                        "device_id": "DEV-001",
                        "device_name": "Cam",
                        "device_type": "Smart Camera",
                        "seed": "abc",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="seed must be an integer"):
        load_configs_from_json(bad_seed)

    bad_id = tmp_path / "bad_id.json"
    bad_id.write_text(
        json.dumps(
            {
                "devices": [
                    {
                        "device_id": "DEV 001",
                        "device_name": "Cam",
                        "device_type": "Smart Camera",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="whitespace"):
        load_configs_from_json(bad_id)

    missing_file = tmp_path / "does_not_exist.json"
    with pytest.raises(ValueError, match="Could not read config file"):
        load_configs_from_json(missing_file)

