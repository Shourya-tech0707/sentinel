# ==============================================================================
# Automated Tests — Owner-Scoped Telemetry Analytics (Milestone B11)
# ==============================================================================
# Uses isolated temporary SQLite databases ONLY. Never modifies sentinel.db.

from __future__ import annotations

import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent
for p in (str(BACKEND_DIR), str(ROOT_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from database.connection import create_sqlite_engine, get_db, init_db  # noqa: E402
from main import app  # noqa: E402
from models.alert import SecurityAlert  # noqa: E402
from models.device import Device  # noqa: E402
from models.telemetry import TelemetryDetection, TelemetryEvent  # noqa: E402
from security.sessions import login_rate_limiter  # noqa: E402

SAME_ORIGIN = {"Origin": "http://127.0.0.1:8000"}
PASS = "a fictional analytics test passphrase 2026"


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


def _register_login_and_create_device(name: str, email: str, dev_name: str, dev_type: str):
    c = TestClient(app)
    assert c.post("/auth/register", json={"name": name, "email": email, "password": PASS}).status_code == 201
    assert c.post("/auth/login", json={"email": email, "password": PASS}).status_code == 200
    csrf = c.cookies.get("sentinel_csrf")
    resp = c.post(
        "/devices",
        json={
            "name": dev_name,
            "device_type": dev_type,
            "location": "Lab Room",
            "reporting_interval": 10,
        },
        headers={**SAME_ORIGIN, "X-CSRF-Token": csrf},
    )
    assert resp.status_code == 201
    return c, resp.json()


def test_analytics_requires_auth_and_rejects_bad_window(tmp_path: Path):
    login_rate_limiter.reset()
    eng, _ = _setup_db(tmp_path / "analytics_auth.db")
    try:
        anon = TestClient(app)
        assert anon.get("/telemetry/analytics").status_code == 401

        c, _ = _register_login_and_create_device(
            "Alice", "alice@example.test", "Temp Node", "Temperature Sensor"
        )
        now = datetime.now(timezone.utc)
        bad = c.get(
            "/telemetry/analytics",
            params={
                "start_time": now.isoformat(),
                "end_time": (now - timedelta(hours=2)).isoformat(),
            },
        )
        assert bad.status_code == 422
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


def test_analytics_aggregates_beyond_page_limit_and_isolates_accounts(tmp_path: Path):
    login_rate_limiter.reset()
    eng, SessionMaker = _setup_db(tmp_path / "analytics_agg.db")
    try:
        alice, alice_dev = _register_login_and_create_device(
            "Alice", "alice2@example.test", "Main Temp", "Temperature Sensor"
        )
        bob, bob_dev = _register_login_and_create_device(
            "Bob", "bob2@example.test", "Bob Cam", "Smart Camera"
        )

        # Insert 215 readings for Alice (more than paginated limit of 200)
        # 200 normal, 10 suspicious, 5 unavailable (anomaly_detected=NULL)
        now = datetime.now(timezone.utc)
        with SessionMaker() as db:
            a_row = db.query(Device).filter(Device.device_id == alice_dev["device_id"]).one()
            b_row = db.query(Device).filter(Device.device_id == bob_dev["device_id"]).one()

            for i in range(215):
                ts = now - timedelta(minutes=i)
                ev = TelemetryEvent(
                    event_id=str(uuid.uuid4()),
                    device_id=a_row.id,
                    public_device_id=a_row.device_id,
                    schema_version="1.0",
                    event_type="telemetry",
                    timestamp=ts,
                    received_at=ts,
                    sequence_number=i + 1,
                    reporting_interval=10,
                    readings={"temperature_c": 24.0, "humidity_percent": 50.0, "battery_percent": 90.0},
                )
                db.add(ev)
                db.flush()
                if i < 5:
                    anom = None
                    method = "unavailable"
                elif i < 15:
                    anom = True
                    method = "ml_and_rules"
                else:
                    anom = False
                    method = "ml_and_rules"
                db.add(
                    TelemetryDetection(
                        telemetry_event_id=ev.id,
                        device_id=a_row.id,
                        anomaly_detected=anom,
                        anomaly_score=None if anom is None else -0.15,
                        ml_anomaly=anom,
                        rule_anomaly=anom,
                        detection_method=method,
                        explanation="Test record",
                        model_version=None if anom is None else "iforest-1.1.0",
                        evaluated_at=ts,
                    )
                )

            # One Bob reading that must NEVER leak into Alice's analytics
            b_ev = TelemetryEvent(
                event_id=str(uuid.uuid4()),
                device_id=b_row.id,
                public_device_id=b_row.device_id,
                schema_version="1.0",
                event_type="telemetry",
                timestamp=now,
                received_at=now,
                sequence_number=1,
                reporting_interval=10,
                readings={"data_transfer_kb": 120.0, "cpu_usage_percent": 20.0, "temperature_c": 35.0, "motion_detected": False},
            )
            db.add(b_ev)
            db.flush()
            db.add(
                TelemetryDetection(
                    telemetry_event_id=b_ev.id,
                    device_id=b_row.id,
                    anomaly_detected=True,
                    detection_method="rules",
                    explanation="Bob alert reading",
                    evaluated_at=now,
                )
            )

            # Two alerts for Alice (1 active high, 1 acknowledged medium)
            db.add(
                SecurityAlert(
                    alert_id="ALT-9001",
                    owner_id=a_row.owner_id,
                    device_id=a_row.id,
                    public_device_id=a_row.device_id,
                    device_name=a_row.name,
                    device_type=a_row.device_type,
                    alert_key="temp:high",
                    risk_level="high",
                    reason="Strong spike",
                    recommended_action="Check room",
                    detection_method="ml_and_rules",
                    status="active",
                    occurrence_count=2,
                    created_at=now - timedelta(minutes=10),
                    last_seen_at=now - timedelta(minutes=2),
                )
            )
            db.add(
                SecurityAlert(
                    alert_id="ALT-9002",
                    owner_id=a_row.owner_id,
                    device_id=a_row.id,
                    public_device_id=a_row.device_id,
                    device_name=a_row.name,
                    device_type=a_row.device_type,
                    alert_key="temp:med",
                    risk_level="medium",
                    reason="Mild spike",
                    recommended_action="Monitor",
                    detection_method="rules",
                    status="acknowledged",
                    occurrence_count=1,
                    created_at=now - timedelta(minutes=20),
                    last_seen_at=now - timedelta(minutes=20),
                )
            )
            db.commit()

        resp = alice.get(
            "/telemetry/analytics",
            params={
                "start_time": (now - timedelta(hours=6)).isoformat(),
                "end_time": (now + timedelta(minutes=1)).isoformat(),
                "buckets": 6,
            },
        )
        assert resp.status_code == 200
        data = resp.json()

        # Exact counts across ALL 215 records (never truncated to 200)
        assert data["total_readings"] == 215
        assert data["normal_readings"] == 200
        assert data["anomalous_readings"] == 10
        assert data["unavailable_readings"] == 5

        assert data["total_alerts"] == 2
        assert data["active_alerts"] == 1
        assert data["acknowledged_alerts"] == 1
        assert data["resolved_alerts"] == 0
        assert data["alert_severity"]["high"] == 1
        assert data["alert_severity"]["medium"] == 1
        assert len(data["time_series"]) == 6
        assert sum(b["normal"] for b in data["time_series"]) == 200
        assert sum(b["suspicious"] for b in data["time_series"]) == 10
        assert sum(b["unavailable"] for b in data["time_series"]) == 5
        assert sum(b["alerts"] for b in data["time_series"]) == 2
        assert sum(sum(row) for row in data["heatmap"]) == 215
        assert len(data["recent_activity"]) == 30
        assert all(item["device_id"] == alice_dev["device_id"] for item in data["recent_activity"])

        # Bob only sees his 1 reading and 0 alerts
        b_resp = bob.get("/telemetry/analytics")
        assert b_resp.status_code == 200
        b_data = b_resp.json()
        assert b_data["total_readings"] == 1
        assert b_data["total_alerts"] == 0

        # B11.1: server-side status=unresolved returns active + acknowledged alerts accurately
        with SessionMaker() as db:
            a_row = db.query(Device).filter(Device.device_id == alice_dev["device_id"]).one()
            db.add(
                SecurityAlert(
                    alert_id="ALT-9003",
                    owner_id=a_row.owner_id,
                    device_id=a_row.id,
                    public_device_id=a_row.device_id,
                    device_name=a_row.name,
                    device_type=a_row.device_type,
                    alert_key="temp:resolved",
                    risk_level="low",
                    reason="Old resolved alert",
                    recommended_action="None",
                    detection_method="rules",
                    status="resolved",
                    occurrence_count=1,
                    created_at=now - timedelta(minutes=30),
                    last_seen_at=now - timedelta(minutes=30),
                )
            )
            db.commit()

        unres = alice.get("/alerts", params={"status": "unresolved", "limit": 1, "offset": 0})
        assert unres.status_code == 200
        unres_data = unres.json()
        assert unres_data["total"] == 2
        assert len(unres_data["items"]) == 1
        assert unres_data["items"][0]["alert_id"] == "ALT-9001"

        unres_p2 = alice.get("/alerts", params={"status": "unresolved", "limit": 1, "offset": 1})
        assert unres_p2.status_code == 200
        assert unres_p2.json()["total"] == 2
        assert unres_p2.json()["items"][0]["alert_id"] == "ALT-9002"
    finally:
        app.dependency_overrides.clear()
        eng.dispose()
