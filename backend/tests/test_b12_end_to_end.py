# ==============================================================================
# Automated End-to-End Pipeline Test — Milestone B12
# ==============================================================================
# Tests the complete data flow on an isolated temporary SQLite database:
#   IoT Simulator payload -> MQTT topic/schema validator -> Ingestion ->
#   SQLite persistence -> Real B9.1 AI AnomalyDetector -> B10.1 Risk & Alerts ->
#   FastAPI REST endpoints (Telemetry, Analytics, Alerts Ack/Resolve, Isolation,
#   Duplicate Rejection, 3-Reading Recovery, Mapping Type Safety).

from __future__ import annotations

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent
for p in (str(BACKEND_DIR), str(ROOT_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from database.connection import create_sqlite_engine, get_db, init_db  # noqa: E402
from iot_simulator.config import DeviceConfig  # noqa: E402
from iot_simulator.devices import create_device  # noqa: E402
from main import app  # noqa: E402
from mqtt.setup_device_mappings import build_mapping_payload  # noqa: E402
from mqtt.topics import build_telemetry_topic  # noqa: E402
from mqtt.validator import validate_telemetry_payload  # noqa: E402
from security.sessions import login_rate_limiter  # noqa: E402
from services.telemetry_service import DeviceMapping, ingest_telemetry_event  # noqa: E402

SAME_ORIGIN = {"Origin": "http://127.0.0.1:8000"}
PASS = "a fictional b12 e2e test passphrase 2026"


def _setup_db(db_path: Path):
    eng = create_sqlite_engine(db_path)
    init_db(eng)
    SessionMaker = sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)

    def override_get_db():
        db = SessionMaker()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return eng, SessionMaker


def _auth_client_with_device(name: str, email: str, dev_name: str, dev_type: str):
    c = TestClient(app)
    assert c.post("/auth/register", json={"name": name, "email": email, "password": PASS}).status_code == 201
    assert c.post("/auth/login", json={"email": email, "password": PASS}).status_code == 200
    csrf = c.cookies.get("sentinel_csrf")
    dev_resp = c.post(
        "/devices",
        json={
            "name": dev_name,
            "device_type": dev_type,
            "location": "Demo Room",
            "reporting_interval": 5,
        },
        headers={**SAME_ORIGIN, "X-CSRF-Token": csrf},
    )
    assert dev_resp.status_code == 201
    return c, dev_resp.json(), csrf


def test_mapping_helper_rejects_type_mismatch():
    with pytest.raises(ValueError, match="Device type mismatch"):
        build_mapping_payload(
            {"DEV-001": {"target_device_id": "DEV-001", "device_type": "Temperature Sensor"}}
        )

    ok = build_mapping_payload(
        {"DEV-003": {"target_device_id": "DEV-003", "device_type": "Temperature Sensor"}}
    )
    assert ok["mappings"]["DEV-003"]["target_device_id"] == "DEV-003"


def test_complete_b12_data_flow_end_to_end(tmp_path: Path):
    login_rate_limiter.reset()
    eng, SessionMaker = _setup_db(tmp_path / "b12_e2e.db")
    try:
        alice, a_dev, a_csrf = _auth_client_with_device(
            "Alice E2E", "alice.e2e@example.test", "Lab Temp", "Temperature Sensor"
        )
        bob, _b_dev, _b_csrf = _auth_client_with_device(
            "Bob E2E", "bob.e2e@example.test", "Bob Cam", "Smart Camera"
        )

        sim_cfg = DeviceConfig(
            device_id="DEV-003",
            device_name="Sim Temp",
            device_type="Temperature Sensor",
            reporting_interval=5,
            seed=42,
        )
        sim_dev = create_device(sim_cfg)
        sim_dev.start()

        topic = build_telemetry_topic("DEV-003")
        mappings = {
            "DEV-003": DeviceMapping(
                target_device_id=a_dev["device_id"],
                device_type="Temperature Sensor",
            )
        }
        now = datetime.now(timezone.utc) - timedelta(seconds=60)

        def send_event(raw_msg: dict, offset_s: int):
            raw_bytes = json.dumps(raw_msg).encode("utf-8")
            validated = validate_telemetry_payload(raw_bytes, topic)
            with SessionMaker() as db:
                return ingest_telemetry_event(
                    db,
                    validated,
                    mappings=mappings,
                    topic=topic,
                    received_at=now + timedelta(seconds=offset_s),
                )

        # 1. Normal simulator telemetry -> accepted + duplicate rejected
        normal_msg = sim_dev.generate_telemetry()
        normal_msg["timestamp"] = now.isoformat().replace("+00:00", "Z")
        out_ok = send_event(normal_msg, 0)
        assert out_ok.status == "accepted"

        out_dup = send_event(normal_msg, 1)
        assert out_dup.status == "duplicate"

        # 2. Abnormal simulator readings -> real B9.1 AI + B10.1 alert generated
        sim_dev.set_mode("abnormal")
        for i in range(2):
            abn_msg = sim_dev.generate_telemetry()
            abn_msg["timestamp"] = (now + timedelta(seconds=5 + i * 5)).isoformat().replace("+00:00", "Z")
            abn_msg["readings"]["temperature_c"] = 58.5
            abn_msg["readings"]["humidity_percent"] = 96.0
            assert send_event(abn_msg, 5 + i * 5).status == "accepted"

        # 3. Verify latest telemetry + AI detection via REST API
        latest = alice.get(f"/devices/{a_dev['device_id']}/telemetry/latest")
        assert latest.status_code == 200
        l_json = latest.json()
        assert l_json["has_telemetry"] is True
        assert l_json["detection"]["anomaly_detected"] is True
        assert l_json["detection"]["detection_method"] in ("ml+rule", "rule", "ml")

        # 4. Verify analytics reflects exact SQLite records
        anl = alice.get("/telemetry/analytics")
        assert anl.status_code == 200
        anl_json = anl.json()
        assert anl_json["total_readings"] == 3
        assert anl_json["normal_readings"] == 1
        assert anl_json["anomalous_readings"] == 2
        assert anl_json["total_alerts"] >= 1

        # 5. Verify alert acknowledge & resolve lifecycle
        alerts_resp = alice.get("/alerts", params={"status": "active"})
        assert alerts_resp.status_code == 200
        alert_items = alerts_resp.json()["items"]
        assert len(alert_items) >= 1
        alert_id = alert_items[0]["alert_id"]

        ack = alice.patch(f"/alerts/{alert_id}/acknowledge", headers={**SAME_ORIGIN, "X-CSRF-Token": a_csrf})
        assert ack.status_code == 200
        assert ack.json()["status"] == "acknowledged"

        unres = alice.get("/alerts", params={"status": "unresolved"})
        assert unres.status_code == 200
        assert any(i["alert_id"] == alert_id for i in unres.json()["items"])

        res = alice.patch(f"/alerts/{alert_id}/resolve", headers={**SAME_ORIGIN, "X-CSRF-Token": a_csrf})
        assert res.status_code == 200
        assert res.json()["status"] == "resolved"

        # 6. Verify 3 consecutive normal readings keep device healthy/low risk
        sim_dev.restore_normal()
        for i in range(3):
            rec_msg = sim_dev.generate_telemetry()
            rec_msg["timestamp"] = (now + timedelta(seconds=30 + i * 5)).isoformat().replace("+00:00", "Z")
            rec_msg["readings"] = {
                "temperature_c": 24.0,
                "humidity_percent": 52.0,
                "battery_percent": 95.0,
            }
            assert send_event(rec_msg, 30 + i * 5).status == "accepted"

        dev_after = alice.get(f"/devices/{a_dev['device_id']}").json()
        assert dev_after["status"] == "online"
        assert dev_after["risk_level"] == "low"

        # 7. Verify strict account isolation — Bob sees zero of Alice's data
        assert bob.get(f"/devices/{a_dev['device_id']}/telemetry/latest").status_code == 404
        assert bob.get(f"/alerts/{alert_id}").status_code == 404
        assert bob.get("/telemetry/analytics").json()["total_readings"] == 0
        assert bob.get("/alerts/summary").json()["total_alerts"] == 0
    finally:
        app.dependency_overrides.clear()
        eng.dispose()
