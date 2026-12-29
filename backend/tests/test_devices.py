# ==============================================================================
# Automated Tests — Owner-Scoped Device Management (Milestone 4)
# ==============================================================================
# Covers all device CRUD, validation, cross-user ownership isolation,
# owner_id manipulation rejection, persistence across restarts, and /health.

from pathlib import Path
import sys

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database.connection import create_sqlite_engine, get_db, init_db  # noqa: E402
from main import app  # noqa: E402
from security.sessions import login_rate_limiter  # noqa: E402

SAME_ORIGIN = {"Origin": "http://127.0.0.1:8000"}
PASS = "a fictional device test passphrase 2026"


def make_env(db_path: Path):
    eng = create_sqlite_engine(db_path)
    init_db(eng)
    TestSession = sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)

    def override_get_db():
        db = TestSession()
        try:
            yield db
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return eng, TestSession


def create_user_client(name: str, email: str) -> TestClient:
    c = TestClient(app)
    assert c.post("/auth/register", json={"name": name, "email": email, "password": PASS}).status_code == 201
    assert c.post("/auth/login", json={"email": email, "password": PASS}).status_code == 200
    return c


def sample_device(**overrides):
    data = {
        "name": "Farm Security Camera",
        "device_type": "Smart Camera",
        "location": "Main Entrance",
        "reporting_interval": 30,
    }
    data.update(overrides)
    return data


@pytest.fixture()
def env(tmp_path):
    login_rate_limiter.reset()
    db_file = tmp_path / "devices_m4.db"
    eng, _ = make_env(db_file)
    try:
        yield db_file, eng
    finally:
        login_rate_limiter.reset()
        app.dependency_overrides.clear()
        eng.dispose()


def test_root_and_health(env):
    c = TestClient(app)
    assert c.get("/").json()["version"] == "0.6.0"
    assert c.get("/health").status_code == 200
    assert c.get("/health").json() == {
        "service": "SENTINEL",
        "status": "healthy",
        "database": "connected",
        "mqtt": "disabled",
    }


# 16. Unauthenticated device access rejected on all 6 endpoints
def test_unauthenticated_device_access_rejected(env):
    c = TestClient(app)
    assert c.get("/devices").status_code == 401
    assert c.get("/devices/summary").status_code == 401
    assert c.get("/devices/DEV-001").status_code == 401
    assert c.post("/devices", json=sample_device(), headers=SAME_ORIGIN).status_code == 401
    assert c.patch("/devices/DEV-001", json={"name": "Nope"}, headers=SAME_ORIGIN).status_code == 401
    assert c.delete("/devices/DEV-001", headers=SAME_ORIGIN).status_code == 401


# 17, 18, 19, 20, 21, 22, 23, 24. Cross-user isolation & per-owner uniqueness
def test_cross_user_isolation_and_shared_names(env):
    alice = create_user_client("Alice", "alice@example.com")
    bob = create_user_client("Bob", "bob@example.com")

    # Alice registers DEV-001
    a_res = alice.post("/devices", json=sample_device(), headers=SAME_ORIGIN)
    assert a_res.status_code == 201
    a_id = a_res.json()["device_id"]

    # Same user duplicate rejected -> 409
    assert alice.post("/devices", json=sample_device(name="farm security camera"), headers=SAME_ORIGIN).status_code == 409

    # Different user (Bob) CAN register identical name & location -> gets DEV-002 (globally unique ID!)
    b_res = bob.post("/devices", json=sample_device(), headers=SAME_ORIGIN)
    assert b_res.status_code == 201
    b_id = b_res.json()["device_id"]
    assert a_id != b_id

    # Alice cannot see, edit, or delete Bob's device (404 — no disclosure)
    assert [d["device_id"] for d in alice.get("/devices").json()] == [a_id]
    assert alice.get(f"/devices/{b_id}").status_code == 404
    assert alice.patch(f"/devices/{b_id}", json={"name": "Hacked"}, headers=SAME_ORIGIN).status_code == 404
    assert alice.delete(f"/devices/{b_id}", headers=SAME_ORIGIN).status_code == 404

    # Bob's device stayed untouched
    assert bob.get(f"/devices/{b_id}").json()["name"] == "Farm Security Camera"

    # Summaries and searches stay strictly scoped per user
    assert alice.get("/devices/summary").json()["total_devices"] == 1
    assert bob.get("/devices/summary").json()["total_devices"] == 1
    assert len(alice.get("/devices?search=Farm").json()) == 1
    assert len(bob.get("/devices?search=Farm").json()) == 1

    # Bob registers a second unique device -> Alice still sees only 1
    bob.post("/devices", json=sample_device(name="Barn Lock", device_type="Smart Lock", location="Barn"), headers=SAME_ORIGIN)
    assert bob.get("/devices/summary").json()["total_devices"] == 2
    assert alice.get("/devices/summary").json()["total_devices"] == 1
    assert alice.get("/devices?search=Barn").json() == []


# 27. Reject client-supplied owner_id & system-managed fields
def test_owner_id_manipulation_and_validation_rejected(env):
    alice = create_user_client("Alice", "alice@example.com")
    assert alice.post("/devices", json=sample_device(owner_id=999), headers=SAME_ORIGIN).status_code == 422
    assert alice.post("/devices", json=sample_device(status="online"), headers=SAME_ORIGIN).status_code == 422
    assert alice.post("/devices", json=sample_device(device_id="DEV-999"), headers=SAME_ORIGIN).status_code == 422

    created = alice.post("/devices", json=sample_device(), headers=SAME_ORIGIN).json()
    did = created["device_id"]
    assert alice.patch(f"/devices/{did}", json={"owner_id": 2}, headers=SAME_ORIGIN).status_code == 422
    assert alice.patch(f"/devices/{did}", json={}, headers=SAME_ORIGIN).status_code == 422
    assert alice.patch(f"/devices/{did}", json={"name": None}, headers=SAME_ORIGIN).status_code == 422


# 30. Persistence across full engine disposal & restart
def test_auth_and_device_persistence_across_restart(tmp_path):
    login_rate_limiter.reset()
    db_file = tmp_path / "restart_m4.db"

    eng1, _ = make_env(db_file)
    alice1 = create_user_client("Alice", "alice@example.com")
    dev = alice1.post("/devices", json=sample_device(name="Pump Sensor", device_type="Industrial Sensor"), headers=SAME_ORIGIN).json()
    assert dev["device_id"] == "DEV-001"
    app.dependency_overrides.clear()
    eng1.dispose()

    # Simulated full restart
    eng2, _ = make_env(db_file)
    alice2 = TestClient(app)
    assert alice2.post("/auth/login", json={"email": "alice@example.com", "password": PASS}).status_code == 200
    assert alice2.get("/auth/me").json()["email"] == "alice@example.com"
    assert alice2.get("/devices/DEV-001").json()["name"] == "Pump Sensor"
    app.dependency_overrides.clear()
    eng2.dispose()
