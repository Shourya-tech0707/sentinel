# ==============================================================================
# Automated Tests — MQTT Telemetry Ingestion & Persistence (Milestone 7.2)
# ==============================================================================
# Uses isolated temporary SQLite databases ONLY. Never modifies sentinel.db.

from __future__ import annotations

import json
import sqlite3
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent
for p in (str(BACKEND_DIR), str(ROOT_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from database.connection import create_sqlite_engine, get_db, init_db  # noqa: E402
from database.migrate_m72 import migrate_database  # noqa: E402
from main import app  # noqa: E402
from models.device import Device  # noqa: E402
from models.telemetry import TelemetryEvent  # noqa: E402
from models.user import User  # noqa: E402
from security.sessions import login_rate_limiter  # noqa: E402
from services.device_status import compute_offline_timeout_seconds, evaluate_offline_devices  # noqa: E402
from services.mqtt_ingestion import MqttIngestionService  # noqa: E402
from services.telemetry_service import DeviceMapping, ingest_telemetry_event  # noqa: E402

SAME_ORIGIN = {"Origin": "http://127.0.0.1:8000"}
PASS = "a fictional telemetry test passphrase 2026"


def _make_payload(
    device_id: str = "DEV-001",
    device_type: str = "Temperature Sensor",
    *,
    timestamp: datetime | None = None,
    seq: int = 1,
    interval: int = 5,
    readings: dict | None = None,
    event_id: str | None = None,
) -> dict:
    ts = (timestamp or datetime.now(timezone.utc)).astimezone(timezone.utc)
    return {
        "schema_version": "1.0",
        "event_id": event_id or str(uuid.uuid4()),
        "device_id": device_id,
        "device_type": device_type,
        "timestamp": ts.isoformat().replace("+00:00", "Z"),
        "sequence_number": seq,
        "event_type": "telemetry",
        "reporting_interval": interval,
        "readings": readings
        or {"temperature_c": 25.4, "humidity_percent": 56.0, "battery_percent": 94.0},
    }


def _setup_db(db_path: Path):
    eng = create_sqlite_engine(db_path)
    init_db(eng)
    SessionMaker = sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)

    def override_get_db():
        db = SessionMaker()
        try:
            yield db
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return eng, SessionMaker


def _register_and_login(name: str, email: str) -> TestClient:
    c = TestClient(app)
    assert c.post("/auth/register", json={"name": name, "email": email, "password": PASS}).status_code == 201
    assert c.post("/auth/login", json={"email": email, "password": PASS}).status_code == 200
    return c


def _create_device(client: TestClient, name="Temp Node", device_type="Temperature Sensor", interval=5) -> dict:
    resp = client.post(
        "/devices",
        json={
            "name": name,
            "device_type": device_type,
            "location": "Lab Room",
            "reporting_interval": interval,
        },
        headers=SAME_ORIGIN,
    )
    assert resp.status_code == 201
    return resp.json()


@pytest.fixture()
def env(tmp_path):
    login_rate_limiter.reset()
    db_file = tmp_path / "telemetry_m72.db"
    eng, SessionMaker = _setup_db(db_file)
    try:
        yield db_file, eng, SessionMaker
    finally:
        login_rate_limiter.reset()
        app.dependency_overrides.clear()
        eng.dispose()


# 1–2. Safe migration & idempotency preserving existing rows
def test_safe_m72_migration_preserves_existing_data(tmp_path):
    db_file = tmp_path / "legacy_m4.db"
    conn = sqlite3.connect(db_file)
    conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)")
    conn.execute("INSERT INTO users (id, name) VALUES (1, 'Keep Me')")
    conn.execute("CREATE TABLE devices (id INTEGER PRIMARY KEY, device_id TEXT UNIQUE)")
    conn.execute("INSERT INTO devices (id, device_id) VALUES (1, 'DEV-001')")
    conn.commit()
    conn.close()

    res1 = migrate_database(db_file, create_backup=True)
    assert res1["migrated"] is True
    assert res1["backup"] is not None
    assert Path(res1["backup"]).is_file()
    assert res1["after"]["counts"]["users"] == 1
    assert res1["after"]["counts"]["devices"] == 1
    assert "telemetry_events" in res1["after"]["tables"]

    # Re-running migration is safe & idempotent
    res2 = migrate_database(db_file, create_backup=False)
    assert res2["migrated"] is False
    assert res2["after"]["counts"]["users"] == 1


# 3–12. Ingestion, rejection rules, duplicates (incl. DB reopen), unusual valid readings
def test_ingestion_validation_ownership_and_duplicates(env):
    db_file, _eng, SessionMaker = env
    client_a = _register_and_login("User A", "a@example.com")
    dev = _create_device(client_a)
    mappings = {"SIM-001": DeviceMapping(target_device_id=dev["device_id"], device_type="Temperature Sensor")}

    db = SessionMaker()
    try:
        now = datetime.now(timezone.utc)
        # Unmapped device rejected
        assert ingest_telemetry_event(db, _make_payload("UNMAPPED-1"), mappings=mappings, received_at=now).status == "rejected"

        # Topic/payload identity mismatch rejected without storing (B8 defense-in-depth)
        assert ingest_telemetry_event(
            db,
            _make_payload("SIM-001"),
            mappings=mappings,
            topic="sentinel/devices/DEV-OTHER/telemetry",
            received_at=now,
        ).status == "rejected"

        # Mismatched device type rejected
        bad_type = _make_payload("SIM-001", device_type="Smart Camera", readings={"motion_detected": False, "data_transfer_kb": 100, "cpu_usage_percent": 20, "temperature_c": 35})
        assert ingest_telemetry_event(db, bad_type, mappings=mappings, received_at=now).status == "rejected"

        # Unknown target device rejected
        bad_map = {"SIM-GHOST": DeviceMapping(target_device_id="DEV-999", device_type="Temperature Sensor")}
        assert ingest_telemetry_event(db, _make_payload("SIM-GHOST"), mappings=bad_map, received_at=now).status == "rejected"

        # Future skew timestamp rejected
        assert ingest_telemetry_event(
            db,
            _make_payload("SIM-001", timestamp=now + timedelta(minutes=20)),
            mappings=mappings,
            received_at=now,
        ).status == "rejected"

        # Valid unusual reading accepted & marks device online (health/risk remain unknown!)
        msg = _make_payload("SIM-001", timestamp=now, readings={"temperature_c": 88.5, "humidity_percent": 95.0, "battery_percent": 1.0})
        out1 = ingest_telemetry_event(db, msg, mappings=mappings, received_at=now)
        assert out1.status == "accepted"

        refreshed = db.query(Device).filter_by(device_id=dev["device_id"]).one()
        assert refreshed.status == "online"
        assert refreshed.health == "unknown"
        # B10 dynamically evaluates severe unusual reading -> high risk
        assert refreshed.risk_level == "high"

        # Duplicate event_id rejected
        out_dup = ingest_telemetry_event(db, msg, mappings=mappings, received_at=now + timedelta(seconds=2))
        assert out_dup.status == "duplicate"
    finally:
        db.close()

    # Duplicate STILL rejected after reopening database via fresh engine
    eng2 = create_sqlite_engine(db_file)
    SM2 = sessionmaker(bind=eng2, autoflush=False, autocommit=False, expire_on_commit=False)
    db2 = SM2()
    try:
        out_reopen = ingest_telemetry_event(db2, msg, mappings=mappings, received_at=now + timedelta(seconds=10))
        assert out_reopen.status == "duplicate"
    finally:
        db2.close()
        eng2.dispose()


# Legacy unowned & inactive owner rejection
def test_unowned_and_inactive_owner_rejected(env):
    _db_file, _eng, SessionMaker = env
    client_a = _register_and_login("User A", "inactive@example.com")
    dev = _create_device(client_a)
    mappings = {"SIM-001": DeviceMapping(target_device_id=dev["device_id"])}

    db = SessionMaker()
    try:
        owner = db.query(User).filter_by(email="inactive@example.com").one()
        owner.is_active = False
        db.commit()
        assert ingest_telemetry_event(db, _make_payload("SIM-001"), mappings=mappings).status == "rejected"

        # Legacy unowned device rejected
        legacy = Device(
            device_id="DEV-LEGACY",
            owner_id=None,
            name="Old Node",
            name_normalized="old node",
            device_type="Temperature Sensor",
            location="Archive",
            location_normalized="archive",
            status="offline",
            health="unknown",
            risk_level="unknown",
            reporting_interval=5,
        )
        db.add(legacy)
        db.commit()
        legacy_map = {"SIM-LEG": DeviceMapping(target_device_id="DEV-LEGACY")}
        assert ingest_telemetry_event(db, _make_payload("SIM-LEG"), mappings=legacy_map).status == "rejected"
    finally:
        db.close()


# 13–17. Connectivity formula, automatic offline, online restore, monotonic last_seen, delayed telemetry
def test_connectivity_timeout_restore_and_monotonic_last_seen(env):
    _db_file, _eng, SessionMaker = env
    client_a = _register_and_login("User A", "conn@example.com")
    dev = _create_device(client_a, interval=5)
    assert compute_offline_timeout_seconds(5) == 15
    assert compute_offline_timeout_seconds(30) == 90

    mappings = {"SIM-001": DeviceMapping(target_device_id=dev["device_id"])}
    base = datetime.now(timezone.utc) - timedelta(seconds=60)

    db = SessionMaker()
    try:
        # Initial telemetry marks online
        assert ingest_telemetry_event(db, _make_payload("SIM-001", timestamp=base, seq=1), mappings=mappings, received_at=base).status == "accepted"

        # Delayed telemetry (earlier received_at) does NOT move last_seen backwards
        earlier = base - timedelta(seconds=10)
        assert ingest_telemetry_event(db, _make_payload("SIM-001", timestamp=earlier, seq=2), mappings=mappings, received_at=earlier).status == "accepted"
        row = db.query(Device).filter_by(device_id=dev["device_id"]).one()
        assert row.last_seen.replace(tzinfo=timezone.utc) == base

        # After 16 seconds (> 15s threshold), automatic evaluator marks offline
        # without overwriting health or dynamic risk_level (B10).
        risk_before_offline = row.risk_level
        assert evaluate_offline_devices(db, now=base + timedelta(seconds=16)) == 1
        db.refresh(row)
        assert row.status == "offline"
        assert row.health == "unknown"
        assert row.risk_level == risk_before_offline

        # Isolated devices are NOT overwritten
        row.status = "isolated"
        db.commit()
        assert evaluate_offline_devices(db, now=base + timedelta(seconds=60)) == 0
        db.refresh(row)
        assert row.status == "isolated"

        # Restore to offline and send new telemetry -> back online
        row.status = "offline"
        db.commit()
        resumed = base + timedelta(seconds=65)
        assert ingest_telemetry_event(db, _make_payload("SIM-001", timestamp=resumed, seq=3), mappings=mappings, received_at=resumed).status == "accepted"
        db.refresh(row)
        assert row.status == "online"
        assert row.last_seen.replace(tzinfo=timezone.utc) == resumed
    finally:
        db.close()


# 18. Transaction rollback on unexpected DB failure
def test_transaction_rollback_on_db_error(env):
    _db_file, _eng, SessionMaker = env
    client_a = _register_and_login("User A", "rb@example.com")
    dev = _create_device(client_a)
    mappings = {"SIM-001": DeviceMapping(target_device_id=dev["device_id"])}

    db = SessionMaker()
    try:
        with patch.object(db, "commit", side_effect=SQLAlchemyError("disk full")):
            out = ingest_telemetry_event(db, _make_payload("SIM-001"), mappings=mappings)
        assert out.status == "error"
        assert db.query(TelemetryEvent).count() == 0
    finally:
        db.close()


# 19–25. Authenticated telemetry REST endpoints & cross-account isolation
def test_telemetry_api_endpoints_and_cross_account_isolation(env):
    _db_file, _eng, SessionMaker = env
    client_a = _register_and_login("Alice", "alice@example.com")
    client_b = _register_and_login("Bob", "bob@example.com")
    dev_a = _create_device(client_a, name="Alice Sensor")
    dev_id = dev_a["device_id"]

    # Unauthenticated access rejected
    anon = TestClient(app)
    assert anon.get(f"/devices/{dev_id}/telemetry/latest").status_code == 401
    assert anon.get(f"/devices/{dev_id}/telemetry").status_code == 401
    assert anon.get("/telemetry/summary").status_code == 401

    # Empty state before any telemetry
    empty_latest = client_a.get(f"/devices/{dev_id}/telemetry/latest")
    assert empty_latest.status_code == 200
    assert empty_latest.json()["has_telemetry"] is False

    # Ingest 3 readings with known receipt times
    mappings = {"SIM-001": DeviceMapping(target_device_id=dev_id)}
    t0 = datetime.now(timezone.utc) - timedelta(seconds=30)
    db = SessionMaker()
    try:
        for i in range(3):
            ts = t0 + timedelta(seconds=i * 5)
            ingest_telemetry_event(db, _make_payload("SIM-001", timestamp=ts, seq=i + 1), mappings=mappings, received_at=ts)
    finally:
        db.close()

    # Latest
    latest = client_a.get(f"/devices/{dev_id}/telemetry/latest").json()
    assert latest["has_telemetry"] is True
    assert latest["sequence_number"] == 3

    # Pagination (newest first)
    hist = client_a.get(f"/devices/{dev_id}/telemetry?limit=2&offset=0").json()
    assert hist["total"] == 3
    assert [item["sequence_number"] for item in hist["items"]] == [3, 2]

    # Date filter
    mid = (t0 + timedelta(seconds=5)).isoformat().replace("+00:00", "Z")
    filtered = client_a.get(f"/devices/{dev_id}/telemetry", params={"start_time": mid}).json()
    assert filtered["total"] == 2

    # Summaries
    dev_sum = client_a.get(f"/devices/{dev_id}/telemetry/summary").json()
    assert dev_sum["total_readings"] == 3
    assert dev_sum["status"] == "online"

    acc_sum = client_a.get("/telemetry/summary").json()
    assert acc_sum["total_telemetry_records"] == 3
    assert acc_sum["reporting_devices"] == 1
    assert acc_sum["online_devices"] == 1

    # Bob CANNOT access Alice's telemetry (404)
    assert client_b.get(f"/devices/{dev_id}/telemetry/latest").status_code == 404
    assert client_b.get(f"/devices/{dev_id}/telemetry").status_code == 404
    assert client_b.get(f"/devices/{dev_id}/telemetry/summary").status_code == 404
    bob_sum = client_b.get("/telemetry/summary").json()
    assert bob_sum["total_telemetry_records"] == 0


# 26–31. MQTT disabled, broker unavailable, queue cap, graceful shutdown, no duplicate subscribers
def test_ingestion_service_lifecycle_and_queue_capacity(env):
    import time as _time

    _db_file, _eng, SessionMaker = env

    # Disabled mode
    disabled = MqttIngestionService(SessionMaker, enabled=False)
    disabled.start()
    assert disabled.get_mqtt_state() == "disabled"
    disabled.stop()

    # Broker unavailable handled gracefully
    class DownSub:
        is_connected = False
        is_subscribed = False
        auth_failed = False

        def connect(self):
            return False

        def disconnect(self):
            pass

    down = MqttIngestionService(
        SessionMaker,
        enabled=True,
        mappings={},
        backoff_schedule=(0.5,),
        subscriber_factory=lambda _s: DownSub(),
        log_fn=lambda _m: None,
    )
    down.start()
    down.start()  # idempotent — no duplicate start
    deadline = _time.monotonic() + 1.0
    while down.connect_attempts < 1 and _time.monotonic() < deadline:
        _time.sleep(0.02)
    assert down.get_mqtt_state() == "disconnected"
    assert down.mapping_warning is not None
    down.stop()

    # Queue capacity drop counter when full
    bounded = MqttIngestionService(SessionMaker, enabled=True, max_queue_size=2)
    bounded._enqueue_message("sentinel/devices/DEV-001/telemetry", b"{}")
    bounded._enqueue_message("sentinel/devices/DEV-001/telemetry", b"{}")
    bounded._enqueue_message("sentinel/devices/DEV-001/telemetry", b"{}")
    assert bounded.dropped_count == 1


# ==============================================================================
# Milestone 7.2.1 — Startup Recovery & Reliability Regression Tests
# ==============================================================================

def test_startup_recovery_reconnect_and_ingest_after_broker_appears(env):
    import time as _time

    _db_file, _eng, SessionMaker = env
    client_a = _register_and_login("Recovery User", "recover@example.com")
    dev = _create_device(client_a, name="Recovery Sensor")
    mappings = {"DEV-003": DeviceMapping(target_device_id=dev["device_id"], device_type="Temperature Sensor")}

    broker_up = [False]
    state = {"connect_calls": 0, "sub_calls": 0}

    class RecoverableSub:
        def __init__(self):
            self.is_connected = False
            self.is_subscribed = False
            self.auth_failed = False

        def connect(self):
            state["connect_calls"] += 1
            if not broker_up[0]:
                return False
            self.is_connected = True
            self.is_subscribed = True
            state["sub_calls"] += 1
            return True

        def wait_until_subscribed(self, timeout=1.0):
            return self.is_subscribed

        def disconnect(self):
            self.is_connected = False
            self.is_subscribed = False

        def drop_connection(self):
            self.is_connected = False
            self.is_subscribed = False

    holder = {}

    def factory(_s):
        sub = RecoverableSub()
        holder["sub"] = sub
        return sub

    logs = []
    svc = MqttIngestionService(
        SessionMaker,
        enabled=True,
        mappings=mappings,
        backoff_schedule=(0.05, 0.1),
        subscriber_factory=factory,
        log_fn=logs.append,
    )
    svc.start()
    try:
        # 1. Started with broker down -> disconnected, keeps retrying
        deadline = _time.monotonic() + 1.0
        while state["connect_calls"] < 1 and _time.monotonic() < deadline:
            _time.sleep(0.02)
        assert svc.get_mqtt_state() == "disconnected"

        # 2 & 3. Broker starts later -> recovers automatically & subscribes
        broker_up[0] = True
        deadline = _time.monotonic() + 1.5
        while svc.get_mqtt_state() != "connected" and _time.monotonic() < deadline:
            _time.sleep(0.02)
        assert svc.get_mqtt_state() == "connected"
        assert state["sub_calls"] == 1

        # 4 & 5. Broker drops and restarts -> reconnects cleanly without duplicates
        broker_up[0] = False
        holder["sub"].drop_connection()
        broker_up[0] = True
        deadline = _time.monotonic() + 1.5
        while state["sub_calls"] < 2 and _time.monotonic() < deadline:
            _time.sleep(0.02)
        assert svc.get_mqtt_state() == "connected"
        assert state["sub_calls"] == 2

        # 6. Calling start() again does NOT spawn duplicate workers or subscriptions
        worker_ref = svc._worker
        sup_ref = svc._supervisor
        svc.start()
        assert svc._worker is worker_ref
        assert svc._supervisor is sup_ref

        # 10. Telemetry ingested cleanly after recovery
        msg = _make_payload("DEV-003", seq=1)
        svc._enqueue_message("sentinel/devices/DEV-003/telemetry", json.dumps(msg).encode("utf-8"))
        deadline = _time.monotonic() + 1.5
        while svc.accepted_count < 1 and _time.monotonic() < deadline:
            _time.sleep(0.02)
        assert svc.accepted_count == 1
        assert client_a.get(f"/devices/{dev['device_id']}/telemetry/latest").json()["has_telemetry"] is True
    finally:
        # 7. Clean shutdown during retry/operation
        svc.stop()
        assert svc._supervisor is None
        assert svc._worker is None


def test_invalid_credentials_halt_retries_and_warn_missing_mapping(env):
    import time as _time

    _db_file, _eng, SessionMaker = env

    class AuthFailSub:
        def __init__(self):
            self.is_connected = False
            self.is_subscribed = False
            self.auth_failed = False
            self.calls = 0

        def connect(self):
            self.calls += 1
            self.auth_failed = True
            return False

        def disconnect(self):
            pass

    holder = {}
    logs = []
    svc = MqttIngestionService(
        SessionMaker,
        enabled=True,
        mappings={},  # missing mappings -> must emit clear warning!
        backoff_schedule=(0.02, 0.02),
        subscriber_factory=lambda _s: holder.setdefault("sub", AuthFailSub()),
        log_fn=logs.append,
    )
    svc.start()
    try:
        deadline = _time.monotonic() + 1.0
        while svc.get_mqtt_state() != "error" and _time.monotonic() < deadline:
            _time.sleep(0.02)
        assert svc.get_mqtt_state() == "error"
        assert svc.mapping_warning is not None
        assert any("no valid device mappings" in line.lower() for line in logs)
        # Wait briefly and confirm retries stopped at 1 call (no infinite loop)
        _time.sleep(0.15)
        assert holder["sub"].calls == 1
    finally:
        svc.stop()


def test_clean_shutdown_interrupts_pending_retry(env):
    import time as _time

    _db_file, _eng, SessionMaker = env

    class AlwaysDownSub:
        is_connected = False
        is_subscribed = False
        auth_failed = False

        def connect(self):
            return False

        def disconnect(self):
            pass

    svc = MqttIngestionService(
        SessionMaker,
        enabled=True,
        mappings={},
        backoff_schedule=(30.0,),  # long retry wait — stop() must interrupt immediately
        subscriber_factory=lambda _s: AlwaysDownSub(),
        log_fn=lambda _m: None,
    )
    svc.start()
    _time.sleep(0.1)
    t0 = _time.monotonic()
    svc.stop()
    elapsed = _time.monotonic() - t0
    assert elapsed < 1.5, f"Shutdown did not interrupt pending retry quickly ({elapsed:.2f}s)"


# ==============================================================================
# Milestone B9 — Anomaly Detection Persistence & Migration Tests
# ==============================================================================

def test_safe_b9_migration_preserves_existing_telemetry(tmp_path):
    from database.migrate_b9 import migrate_database as migrate_b9

    db_file = tmp_path / "legacy_m72.db"
    conn = sqlite3.connect(db_file)
    conn.execute("CREATE TABLE devices (id INTEGER PRIMARY KEY, device_id TEXT UNIQUE)")
    conn.execute("INSERT INTO devices (id, device_id) VALUES (1, 'DEV-001')")
    conn.execute("CREATE TABLE telemetry_events (id INTEGER PRIMARY KEY, event_id TEXT UNIQUE)")
    conn.execute("INSERT INTO telemetry_events (id, event_id) VALUES (1, 'evt-1')")
    conn.commit()
    conn.close()

    res1 = migrate_b9(db_file, create_backup=True)
    assert res1["migrated"] is True
    assert Path(res1["backup"]).is_file()
    assert res1["after"]["counts"]["telemetry_events"] == 1
    assert "telemetry_detections" in res1["after"]["tables"]

    res2 = migrate_b9(db_file, create_backup=False)
    assert res2["migrated"] is False


def test_detection_persisted_and_unavailable_never_stored_as_normal(env, tmp_path):
    from ai_engine.detector import AnomalyDetector
    from models.telemetry import TelemetryDetection

    _db_file, _eng, SessionMaker = env
    client = _register_and_login("AI User", "aiuser@example.com")
    dev = _create_device(client, name="AI Temp Node")
    mappings = {"DEV-003": DeviceMapping(target_device_id=dev["device_id"], device_type="Temperature Sensor")}

    empty_detector = AnomalyDetector(models_dir=tmp_path)  # no model files!
    db = SessionMaker()
    try:
        now = datetime.now(timezone.utc)
        # Normal reading with unavailable ML model -> MUST persist anomaly_detected=None!
        m_norm = _make_payload("DEV-003", timestamp=now, seq=1)
        assert ingest_telemetry_event(db, m_norm, mappings=mappings, received_at=now, detector=empty_detector).status == "accepted"

        # Abnormal reading with unavailable ML model -> rule catches it (True, method='rule')
        m_abn = _make_payload(
            "DEV-003",
            timestamp=now + timedelta(seconds=5),
            seq=2,
            readings={"temperature_c": 52.0, "humidity_percent": 90.0, "battery_percent": 90.0},
        )
        assert ingest_telemetry_event(db, m_abn, mappings=mappings, received_at=now + timedelta(seconds=5), detector=empty_detector).status == "accepted"

        det_rows = db.query(TelemetryDetection).order_by(TelemetryDetection.id.asc()).all()
        assert len(det_rows) == 2
        assert det_rows[0].anomaly_detected is None
        assert det_rows[0].detection_method == "unavailable"
        assert det_rows[1].anomaly_detected is True
        assert det_rows[1].detection_method == "rule"
        assert det_rows[1].ml_anomaly is None
    finally:
        db.close()

    latest = client.get(f"/devices/{dev['device_id']}/telemetry/latest").json()
    assert latest["detection"]["anomaly_detected"] is True
    assert latest["detection"]["detection_method"] == "rule"

    hist = client.get(f"/devices/{dev['device_id']}/telemetry").json()
    assert hist["items"][1]["detection"]["anomaly_detected"] is None
    assert hist["items"][1]["detection"]["detection_method"] == "unavailable"
