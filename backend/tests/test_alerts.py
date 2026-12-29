# ==============================================================================
# Automated Tests — Risk Assessment & Security Alert System (Milestone B10)
# ==============================================================================
# Uses isolated temporary SQLite databases ONLY. Never modifies sentinel.db.

from __future__ import annotations

import sqlite3
import sys
import uuid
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

from ai_engine.detector import DetectionResult  # noqa: E402
from database.connection import create_sqlite_engine, get_db, init_db  # noqa: E402
from database.migrate_b10 import migrate_database as migrate_b10  # noqa: E402
from main import app  # noqa: E402
from models.alert import SecurityAlert  # noqa: E402
from models.device import Device  # noqa: E402
from security.sessions import login_rate_limiter  # noqa: E402
from services.risk_assessment import assess_risk  # noqa: E402
from services.telemetry_service import DeviceMapping, ingest_telemetry_event  # noqa: E402

SAME_ORIGIN = {"Origin": "http://127.0.0.1:8000"}
PASS = "a fictional alert test passphrase 2026"


class FakeDetector:
    """Deterministic detector returning a preset DetectionResult."""

    def __init__(self, result: DetectionResult):
        self.result = result

    def predict(self, device_type: str, readings: dict) -> DetectionResult:
        return self.result


def _payload(device_id="DEV-003", device_type="Temperature Sensor", ts=None, seq=1, readings=None):
    when = (ts or datetime.now(timezone.utc)).astimezone(timezone.utc)
    return {
        "schema_version": "1.0",
        "event_id": str(uuid.uuid4()),
        "device_id": device_id,
        "device_type": device_type,
        "timestamp": when.isoformat().replace("+00:00", "Z"),
        "sequence_number": seq,
        "event_type": "telemetry",
        "reporting_interval": 5,
        "readings": readings or {"temperature_c": 24.5, "humidity_percent": 55.0, "battery_percent": 95.0},
    }


def _setup_env(db_path: Path):
    eng = create_sqlite_engine(db_path)
    init_db(eng)
    SM = sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)

    def override_get_db():
        db = SM()
        try:
            yield db
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return eng, SM


def _auth_client(name: str, email: str) -> TestClient:
    c = TestClient(app)
    assert c.post("/auth/register", json={"name": name, "email": email, "password": PASS}).status_code == 201
    assert c.post("/auth/login", json={"email": email, "password": PASS}).status_code == 200
    return c


def _create_temp_device(client: TestClient, name="Lab Sensor") -> dict:
    r = client.post(
        "/devices",
        json={"name": name, "device_type": "Temperature Sensor", "location": "Lab", "reporting_interval": 5},
        headers=SAME_ORIGIN,
    )
    assert r.status_code == 201
    return r.json()


@pytest.fixture()
def env(tmp_path):
    login_rate_limiter.reset()
    db_file = tmp_path / "alerts_b10.db"
    eng, SM = _setup_env(db_file)
    try:
        yield db_file, eng, SM
    finally:
        login_rate_limiter.reset()
        app.dependency_overrides.clear()
        eng.dispose()


# 1–4. Risk assessment rules (never turns isolated ML blip into High risk!)
def test_risk_assessment_levels_and_false_positive_protection():
    normal_r = {"temperature_c": 25.0, "humidity_percent": 55.0, "battery_percent": 95.0}
    severe_r = {"temperature_c": 54.0, "humidity_percent": 94.0, "battery_percent": 90.0}

    # Unavailable -> unknown, no alert
    u = assess_risk(
        device_type="Temperature Sensor", device_name="Lab", readings=normal_r,
        anomaly_detected=None, ml_anomaly=None, rule_anomaly=None, detection_method="unavailable",
    )
    assert u.risk_level == "unknown" and u.should_alert is False

    # Normal -> low, no alert
    ok = assess_risk(
        device_type="Temperature Sensor", device_name="Lab", readings=normal_r,
        anomaly_detected=False, ml_anomaly=False, rule_anomaly=False, detection_method="none",
    )
    assert ok.risk_level == "low" and ok.should_alert is False

    # Isolated ML-only anomaly -> LOW (protects against false positives!)
    iso_ml = assess_risk(
        device_type="Temperature Sensor", device_name="Lab", readings=normal_r,
        anomaly_detected=True, ml_anomaly=True, rule_anomaly=False,
        detection_method="ml", recent_suspicious_count=0,
    )
    assert iso_ml.risk_level == "low" and iso_ml.should_alert is False

    # Repeated ML-only -> MEDIUM alert
    rep_ml = assess_risk(
        device_type="Temperature Sensor", device_name="Lab", readings=normal_r,
        anomaly_detected=True, ml_anomaly=True, rule_anomaly=False,
        detection_method="ml", recent_suspicious_count=1,
    )
    assert rep_ml.risk_level == "medium" and rep_ml.should_alert is True

    # Combined ML + Rule + severe reading -> HIGH alert
    high = assess_risk(
        device_type="Temperature Sensor", device_name="Lab", readings=severe_r,
        anomaly_detected=True, ml_anomaly=True, rule_anomaly=True,
        detection_method="ml+rule", triggered_rules=("temperature_out_of_band",),
        recent_suspicious_count=0,
    )
    assert high.risk_level == "high" and high.should_alert is True


# 5–9. Alert generation, deduplication, escalation, recovery, unavailable ML
def test_alert_dedup_escalation_recovery_and_unavailable_ml(env):
    _db_file, _eng, SM = env
    client_a = _auth_client("Alice", "alice_b10@example.com")
    dev = _create_temp_device(client_a, "Storage Temp")
    mappings = {"DEV-003": DeviceMapping(target_device_id=dev["device_id"], device_type="Temperature Sensor")}

    det_unavail = FakeDetector(DetectionResult(None, None, "Unavailable", "unavailable", None, None, False))
    det_medium = FakeDetector(DetectionResult(True, 0.08, "Rule triggered", "rule", "iforest-1.1.0", False, True, ("temperature_out_of_band",)))
    det_high = FakeDetector(DetectionResult(True, 0.25, "ML+Rule severe", "ml+rule", "iforest-1.1.0", True, True, ("temperature_out_of_band",)))
    det_normal = FakeDetector(DetectionResult(False, -0.05, "Normal", "none", "iforest-1.1.0", False, False))

    base = datetime.now(timezone.utc) - timedelta(minutes=2)
    db = SM()
    try:
        # Unavailable ML keeps device risk_level as 'unknown' & generates NO alert
        ingest_telemetry_event(db, _payload(ts=base, seq=1), mappings=mappings, received_at=base, detector=det_unavail)
        assert db.query(Device).filter_by(device_id=dev["device_id"]).one().risk_level == "unknown"
        assert db.query(SecurityAlert).count() == 0

        # Two medium readings inside cooldown -> ONE deduplicated alert with occurrence_count=2
        ingest_telemetry_event(
            db,
            _payload(ts=base + timedelta(seconds=5), seq=2, readings={"temperature_c": 37.0, "humidity_percent": 55.0, "battery_percent": 94.0}),
            mappings=mappings,
            received_at=base + timedelta(seconds=5),
            detector=det_medium,
        )
        ingest_telemetry_event(
            db,
            _payload(ts=base + timedelta(seconds=10), seq=3, readings={"temperature_c": 38.0, "humidity_percent": 55.0, "battery_percent": 94.0}),
            mappings=mappings,
            received_at=base + timedelta(seconds=10),
            detector=det_medium,
        )
        alerts = db.query(SecurityAlert).all()
        assert len(alerts) == 1
        assert alerts[0].risk_level == "medium"
        assert alerts[0].occurrence_count == 2
        assert db.query(Device).filter_by(device_id=dev["device_id"]).one().risk_level == "medium"

        # Severe reading escalates EXISTING alert in place to HIGH (still 1 row!)
        ingest_telemetry_event(
            db,
            _payload(ts=base + timedelta(seconds=15), seq=4, readings={"temperature_c": 54.0, "humidity_percent": 93.0, "battery_percent": 92.0}),
            mappings=mappings,
            received_at=base + timedelta(seconds=15),
            detector=det_high,
        )
        alerts = db.query(SecurityAlert).all()
        assert len(alerts) == 1
        assert alerts[0].risk_level == "high"
        assert alerts[0].occurrence_count == 3
        assert db.query(Device).filter_by(device_id=dev["device_id"]).one().risk_level == "high"

        # Unavailable reading while HIGH does NOT silently downgrade risk!
        ingest_telemetry_event(
            db,
            _payload(ts=base + timedelta(seconds=20), seq=5),
            mappings=mappings,
            received_at=base + timedelta(seconds=20),
            detector=det_unavail,
        )
        assert db.query(Device).filter_by(device_id=dev["device_id"]).one().risk_level == "high"

        # Recovery: 3 consecutive normal readings restore device.risk_level to 'low'
        for i in range(3):
            ingest_telemetry_event(
                db,
                _payload(ts=base + timedelta(seconds=25 + i * 5), seq=6 + i),
                mappings=mappings,
                received_at=base + timedelta(seconds=25 + i * 5),
                detector=det_normal,
            )
        assert db.query(Device).filter_by(device_id=dev["device_id"]).one().risk_level == "low"
        # Historical unresolved alert remains preserved for user review
        assert db.query(SecurityAlert).count() == 1
    finally:
        db.close()


# 7–8. Authenticated API endpoints, acknowledge/resolve lifecycle, and cross-account isolation
def test_alert_api_endpoints_and_authorization(env):
    _db_file, _eng, SM = env
    alice = _auth_client("Alice", "alice_api@example.com")
    bob = _auth_client("Bob", "bob_api@example.com")
    dev_a = _create_temp_device(alice, "Alice Rack")
    mappings = {"DEV-003": DeviceMapping(target_device_id=dev_a["device_id"], device_type="Temperature Sensor")}
    det_high = FakeDetector(DetectionResult(True, 0.25, "High temp", "ml+rule", "iforest-1.1.0", True, True, ("temperature_out_of_band",)))

    db = SM()
    try:
        ingest_telemetry_event(
            db,
            _payload(readings={"temperature_c": 54.0, "humidity_percent": 94.0, "battery_percent": 90.0}),
            mappings=mappings,
            detector=det_high,
        )
    finally:
        db.close()

    # Unauthenticated blocked
    anon = TestClient(app)
    assert anon.get("/alerts").status_code == 401
    assert anon.get("/alerts/summary").status_code == 401

    # Alice sees her alert
    listing = alice.get("/alerts").json()
    assert listing["total"] == 1
    alert_id = listing["items"][0]["alert_id"]
    assert alert_id.startswith("ALT-")
    assert listing["items"][0]["status"] == "active"

    # Bob CANNOT see, acknowledge, or resolve Alice's alert
    assert bob.get("/alerts").json()["total"] == 0
    assert bob.get("/alerts/summary").json()["total_alerts"] == 0
    assert bob.get(f"/alerts/{alert_id}").status_code == 404
    assert bob.patch(f"/alerts/{alert_id}/acknowledge", headers=SAME_ORIGIN).status_code == 404
    assert bob.patch(f"/alerts/{alert_id}/resolve", headers=SAME_ORIGIN).status_code == 404

    # Alice acknowledges -> resolves
    ack = alice.patch(f"/alerts/{alert_id}/acknowledge", headers=SAME_ORIGIN)
    assert ack.status_code == 200 and ack.json()["status"] == "acknowledged"

    res = alice.patch(f"/alerts/{alert_id}/resolve", headers=SAME_ORIGIN)
    assert res.status_code == 200 and res.json()["status"] == "resolved"

    # Cannot acknowledge an already-resolved alert (409)
    assert alice.patch(f"/alerts/{alert_id}/acknowledge", headers=SAME_ORIGIN).status_code == 409

    # Summary reflects resolved alert
    summary = alice.get("/alerts/summary").json()
    assert summary["total_alerts"] == 1
    assert summary["resolved_alerts"] == 1
    assert summary["active_alerts"] == 0
    assert summary["high_risk_alerts"] == 0


# 10. Safe B10 migration preserves existing data
def test_safe_b10_migration_preserves_existing_rows(tmp_path):
    db_file = tmp_path / "legacy_b9.db"
    conn = sqlite3.connect(db_file)
    conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)")
    conn.execute("INSERT INTO users (id, name) VALUES (1, 'Alice')")
    conn.execute("CREATE TABLE devices (id INTEGER PRIMARY KEY, device_id TEXT UNIQUE)")
    conn.execute("INSERT INTO devices (id, device_id) VALUES (1, 'DEV-001')")
    conn.commit()
    conn.close()

    res1 = migrate_b10(db_file, create_backup=True)
    assert res1["migrated"] is True
    assert Path(res1["backup"]).is_file()
    assert "security_alerts" in res1["after"]["tables"]
    assert res1["after"]["counts"]["users"] == 1
    assert res1["after"]["counts"]["devices"] == 1

    res2 = migrate_b10(db_file, create_backup=False)
    assert res2["migrated"] is False


# ==============================================================================
# Milestone B10.1 — Alert Lifecycle Regression Tests
# ==============================================================================

def test_resolved_high_risk_does_not_suppress_renewed_high_alert(env):
    from services.alert_service import resolve_alert

    _db_file, _eng, SM = env
    alice = _auth_client("Alice", "realert@example.com")
    dev = _create_temp_device(alice, "Boiler Sensor")
    mappings = {"DEV-003": DeviceMapping(target_device_id=dev["device_id"], device_type="Temperature Sensor")}
    det_high = FakeDetector(DetectionResult(True, 0.28, "Severe spike", "ml+rule", "iforest-1.1.0", True, True, ("temperature_out_of_band",)))
    severe = {"temperature_c": 55.0, "humidity_percent": 94.0, "battery_percent": 90.0}

    base = datetime.now(timezone.utc) - timedelta(seconds=60)
    db = SM()
    try:
        ingest_telemetry_event(db, _payload(ts=base, seq=1, readings=severe), mappings=mappings, received_at=base, detector=det_high)
        first = db.query(SecurityAlert).one()
        resolve_alert(db, first.owner_id, first.alert_id)

        # Renewed high-risk reading just 30s later (inside 5-min cooldown!) MUST create a new active alert
        ingest_telemetry_event(db, _payload(ts=base + timedelta(seconds=30), seq=2, readings=severe), mappings=mappings, received_at=base + timedelta(seconds=30), detector=det_high)
        all_alerts = db.query(SecurityAlert).order_by(SecurityAlert.id.asc()).all()
        assert len(all_alerts) == 2
        assert all_alerts[0].status == "resolved"
        assert all_alerts[1].status == "active"
        assert all_alerts[1].risk_level == "high"
        assert db.query(Device).filter_by(device_id=dev["device_id"]).one().risk_level == "high"
    finally:
        db.close()


def test_cooldown_boundaries_299_300_301_seconds(env):
    _db_file, _eng, SM = env
    alice = _auth_client("Alice", "cooldown@example.com")
    dev = _create_temp_device(alice, "Cooldown Temp")
    mappings = {"DEV-003": DeviceMapping(target_device_id=dev["device_id"], device_type="Temperature Sensor")}
    det_med = FakeDetector(DetectionResult(True, 0.08, "Rule triggered", "rule", "iforest-1.1.0", False, True, ("temperature_out_of_band",)))
    med_r = {"temperature_c": 37.0, "humidity_percent": 55.0, "battery_percent": 95.0}

    t0 = datetime.now(timezone.utc) - timedelta(seconds=1000)
    db = SM()
    try:
        # Initial alert at t0
        ingest_telemetry_event(db, _payload(ts=t0, seq=1, readings=med_r), mappings=mappings, received_at=t0, detector=det_med)
        assert db.query(SecurityAlert).count() == 1

        # 299s later -> within cooldown, deduplicates in place
        t299 = t0 + timedelta(seconds=299)
        ingest_telemetry_event(db, _payload(ts=t299, seq=2, readings=med_r), mappings=mappings, received_at=t299, detector=det_med)
        assert db.query(SecurityAlert).count() == 1
        assert db.query(SecurityAlert).one().occurrence_count == 2

        # 300s after last_seen (exact boundary) -> still deduplicates in place
        t300 = t299 + timedelta(seconds=300)
        ingest_telemetry_event(db, _payload(ts=t300, seq=3, readings=med_r), mappings=mappings, received_at=t300, detector=det_med)
        assert db.query(SecurityAlert).count() == 1
        assert db.query(SecurityAlert).one().occurrence_count == 3

        # 301s after last_seen (past cooldown!) -> creates NEW active alert (no indefinite merging!)
        t301 = t300 + timedelta(seconds=301)
        ingest_telemetry_event(db, _payload(ts=t301, seq=4, readings=med_r), mappings=mappings, received_at=t301, detector=det_med)
        alerts = db.query(SecurityAlert).order_by(SecurityAlert.id.asc()).all()
        assert len(alerts) == 2
        assert alerts[1].status == "active"
        assert alerts[1].occurrence_count == 1
    finally:
        db.close()


def test_acknowledged_alert_reopens_on_escalation_and_low_becomes_unknown_when_unavailable(env):
    from services.alert_service import acknowledge_alert

    _db_file, _eng, SM = env
    alice = _auth_client("Alice", "escalate@example.com")
    dev = _create_temp_device(alice, "Escalate Sensor")
    mappings = {"DEV-003": DeviceMapping(target_device_id=dev["device_id"], device_type="Temperature Sensor")}
    det_med = FakeDetector(DetectionResult(True, 0.08, "Rule triggered", "rule", "iforest-1.1.0", False, True, ("temperature_out_of_band",)))
    det_high = FakeDetector(DetectionResult(True, 0.25, "Severe spike", "ml+rule", "iforest-1.1.0", True, True, ("temperature_out_of_band",)))
    det_normal = FakeDetector(DetectionResult(False, -0.05, "Normal", "none", "iforest-1.1.0", False, False))
    det_unavail = FakeDetector(DetectionResult(None, None, "Unavailable", "unavailable", None, None, False))

    base = datetime.now(timezone.utc) - timedelta(seconds=120)
    db = SM()
    try:
        # Medium alert -> acknowledged
        ingest_telemetry_event(
            db, _payload(ts=base, seq=1, readings={"temperature_c": 37.0, "humidity_percent": 55.0, "battery_percent": 95.0}),
            mappings=mappings, received_at=base, detector=det_med,
        )
        a = db.query(SecurityAlert).one()
        acknowledge_alert(db, a.owner_id, a.alert_id)
        db.refresh(a)
        assert a.status == "acknowledged" and a.acknowledged_at is not None

        # Escalation medium -> high inside cooldown reopens to 'active'
        ingest_telemetry_event(
            db, _payload(ts=base + timedelta(seconds=10), seq=2, readings={"temperature_c": 54.0, "humidity_percent": 94.0, "battery_percent": 90.0}),
            mappings=mappings, received_at=base + timedelta(seconds=10), detector=det_high,
        )
        db.refresh(a)
        assert a.risk_level == "high"
        assert a.status == "active"
        assert a.acknowledged_at is None

        # 3 normal readings -> recover device risk_level to 'low'
        for i in range(3):
            ingest_telemetry_event(
                db, _payload(ts=base + timedelta(seconds=20 + i * 5), seq=3 + i),
                mappings=mappings, received_at=base + timedelta(seconds=20 + i * 5), detector=det_normal,
            )
        assert db.query(Device).filter_by(device_id=dev["device_id"]).one().risk_level == "low"

        # Unavailable ML on previously 'low' device MUST become 'unknown' (not misleadingly stay 'low'!)
        ingest_telemetry_event(
            db, _payload(ts=base + timedelta(seconds=40), seq=6),
            mappings=mappings, received_at=base + timedelta(seconds=40), detector=det_unavail,
        )
        assert db.query(Device).filter_by(device_id=dev["device_id"]).one().risk_level == "unknown"
    finally:
        db.close()
