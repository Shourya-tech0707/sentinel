# ==============================================================================
# Automated Tests — Authentication, Sessions, CSRF, Rate Limits & Migration
# ==============================================================================

from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3
import sys

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database.connection import create_sqlite_engine, get_db, init_db  # noqa: E402
from database.migrate_m4 import migrate_database  # noqa: E402
from main import app  # noqa: E402
from models.session import AuthSession  # noqa: E402
from models.user import User  # noqa: E402
from security.passwords import hash_password, verify_password  # noqa: E402
from security.sessions import CSRF_COOKIE_NAME, SESSION_COOKIE_NAME, login_rate_limiter  # noqa: E402

SAME_ORIGIN = {"Origin": "http://127.0.0.1:8000"}
VALID_PASS = "a fictional test passphrase 🛡️ 2026"


def build_env(db_path: Path):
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
    return eng, TestSession, TestClient(app)


@pytest.fixture()
def env(tmp_path):
    login_rate_limiter.reset()
    db_file = tmp_path / "auth_test.db"
    eng, TestSession, client = build_env(db_file)
    try:
        yield db_file, eng, TestSession, client
    finally:
        login_rate_limiter.reset()
        app.dependency_overrides.clear()
        eng.dispose()


def register_and_login(client: TestClient, name="Alice Demo", email="alice@example.com", password=VALID_PASS):
    reg = client.post("/auth/register", json={"name": name, "email": email, "password": password})
    assert reg.status_code == 201
    login = client.post("/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200
    return reg.json(), login


# 1, 5, 25. Registration, Argon2id hashing & zero password_hash leakage
def test_register_hashes_password_and_hides_hash(env):
    _, _, TestSession, client = env
    res = client.post(
        "/auth/register",
        json={"name": "  Alice Demo  ", "email": "Alice@Example.com", "password": VALID_PASS},
    )
    assert res.status_code == 201
    data = res.json()
    assert data["name"] == "Alice Demo"
    assert "password_hash" not in data
    assert "password" not in data

    db = TestSession()
    try:
        row = db.scalar(select(User).where(User.email_normalized == "alice@example.com"))
        assert row is not None
        assert row.password_hash != VALID_PASS
        assert row.password_hash.startswith("$argon2id$")
        assert verify_password(VALID_PASS, row.password_hash) is True
        assert verify_password("wrong passphrase value", row.password_hash) is False
    finally:
        db.close()


# 2. Duplicate email registration (case-insensitive)
def test_duplicate_email_registration(env):
    _, _, _, client = env
    assert client.post("/auth/register", json={"name": "A", "email": "dup@example.com", "password": VALID_PASS}).status_code == 422
    assert client.post("/auth/register", json={"name": "Alice", "email": "dup@example.com", "password": VALID_PASS}).status_code == 201
    dup = client.post("/auth/register", json={"name": "Alice 2", "email": "DUP@example.com", "password": VALID_PASS})
    assert dup.status_code == 409


# 3 & 4. Invalid email and password rules (15–128 chars, no silent truncation)
def test_invalid_email_and_password_rejected(env):
    _, _, _, client = env
    assert client.post("/auth/register", json={"name": "Alice", "email": "not-an-email", "password": VALID_PASS}).status_code == 422
    assert client.post("/auth/register", json={"name": "Alice", "email": "short@example.com", "password": "too short"}).status_code == 422
    assert client.post("/auth/register", json={"name": "Alice", "email": "long@example.com", "password": "x" * 129}).status_code == 422


# 6, 9, 26. Successful login sets HttpOnly cookie, hides token from JSON, /auth/me works
def test_login_cookie_me_and_no_token_in_json(env):
    _, _, _, client = env
    _, login_res = register_and_login(client)
    body = login_res.json()
    assert "token" not in body
    assert "session_token" not in body
    assert "password_hash" not in body
    assert SESSION_COOKIE_NAME in login_res.cookies
    assert CSRF_COOKIE_NAME in login_res.cookies
    assert "httponly" in login_res.headers.get("set-cookie", "").lower()

    me = client.get("/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.com"


# 7 & 8. Incorrect password and unknown account return identical generic 401
def test_wrong_password_and_unknown_email_generic_401(env):
    _, _, _, client = env
    client.post("/auth/register", json={"name": "Alice", "email": "alice@example.com", "password": VALID_PASS})

    wrong_pw = client.post("/auth/login", json={"email": "alice@example.com", "password": "completely wrong passphrase"})
    unknown = client.post("/auth/login", json={"email": "ghost@example.com", "password": VALID_PASS})

    assert wrong_pw.status_code == 401
    assert unknown.status_code == 401
    assert wrong_pw.json()["detail"] == unknown.json()["detail"]


# 10, 11, 12. Unauthenticated /auth/me, logout & session invalidation
def test_logout_invalidates_session(env):
    _, _, _, client = env
    assert client.get("/auth/me").status_code == 401

    register_and_login(client)
    assert client.get("/auth/me").status_code == 200

    out = client.post("/auth/logout", headers=SAME_ORIGIN)
    assert out.status_code == 200
    assert client.get("/auth/me").status_code == 401


# 13 & 14. Expired & invalid sessions rejected
def test_expired_and_invalid_sessions_rejected(env):
    _, _, TestSession, client = env
    register_and_login(client)

    # Force expiry in SQLite
    db = TestSession()
    try:
        sess = db.scalar(select(AuthSession))
        sess.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
        db.commit()
    finally:
        db.close()

    assert client.get("/auth/me").status_code == 401

    client.cookies.set(SESSION_COOKIE_NAME, "forged-random-token")
    assert client.get("/auth/me").status_code == 401


# 15. Login rate limiting returns HTTP 429 after repeated failures
def test_login_rate_limiting(env):
    _, _, _, client = env
    client.post("/auth/register", json={"name": "Alice", "email": "alice@example.com", "password": VALID_PASS})

    for _ in range(5):
        r = client.post("/auth/login", json={"email": "alice@example.com", "password": "wrong passphrase value"})
        assert r.status_code == 401

    blocked = client.post("/auth/login", json={"email": "alice@example.com", "password": VALID_PASS})
    assert blocked.status_code == 429
    assert "retry-after" in blocked.headers


# 28. CSRF protection (blocks bad Origin, blocks missing Origin+CSRF, accepts valid X-CSRF-Token)
def test_csrf_protection(env):
    _, _, _, client = env
    _, login_res = register_and_login(client)
    csrf_tok = login_res.cookies.get(CSRF_COOKIE_NAME)

    payload = {
        "name": "Gate Cam",
        "device_type": "Smart Camera",
        "location": "Gate",
        "reporting_interval": 30,
    }

    # Evil cross-origin blocked
    evil = client.post("/devices", json=payload, headers={"Origin": "https://evil.example"})
    assert evil.status_code == 403

    # Neither Origin nor X-CSRF-Token blocked
    bare = client.post("/devices", json=payload)
    assert bare.status_code == 403

    # Wrong X-CSRF-Token blocked
    bad_tok = client.post("/devices", json=payload, headers={"X-CSRF-Token": "wrong"})
    assert bad_tok.status_code == 403

    # Valid X-CSRF-Token succeeds even without Origin
    good = client.post("/devices", json=payload, headers={"X-CSRF-Token": csrf_tok})
    assert good.status_code == 201


# 29. Existing Milestone 3 DB migration safety (preserves unowned legacy rows & sequence)
def test_legacy_m3_migration_preserves_unowned_devices(tmp_path):
    legacy_db = tmp_path / "legacy_m3.db"
    conn = sqlite3.connect(legacy_db)
    conn.execute(
        """
        CREATE TABLE devices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            device_id VARCHAR(32) NOT NULL UNIQUE,
            name VARCHAR(60) NOT NULL,
            name_normalized VARCHAR(60) NOT NULL,
            device_type VARCHAR(40) NOT NULL,
            location VARCHAR(100) NOT NULL,
            location_normalized VARCHAR(100) NOT NULL,
            status VARCHAR(24) NOT NULL DEFAULT 'offline',
            health VARCHAR(24) NOT NULL DEFAULT 'unknown',
            risk_level VARCHAR(24) NOT NULL DEFAULT 'unknown',
            reporting_interval INTEGER NOT NULL,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL,
            last_seen DATETIME NULL,
            UNIQUE (name_normalized, location_normalized)
        )
        """
    )
    conn.execute("CREATE TABLE device_id_sequence (id INTEGER PRIMARY KEY, last_number INTEGER NOT NULL)")
    conn.execute("INSERT INTO device_id_sequence (id, last_number) VALUES (1, 1)")
    conn.execute(
        """
        INSERT INTO devices (
            device_id, name, name_normalized, device_type, location,
            location_normalized, status, health, risk_level, reporting_interval,
            created_at, updated_at, last_seen
        ) VALUES (
            'DEV-001', 'Legacy Pump Cam', 'legacy pump cam', 'Smart Camera', 'Pump Room',
            'pump room', 'offline', 'unknown', 'unknown', 30,
            '2026-12-27T00:00:00Z', '2026-12-27T00:00:00Z', NULL
        )
        """
    )
    conn.commit()
    conn.close()

    # Run migration
    result = migrate_database(legacy_db, create_backup=True)
    assert result["migrated"] is True
    assert result["after"]["device_count"] == 1
    assert result["backup"] is not None

    # Verify legacy row stays owner_id = NULL and is NOT handed to first registered user
    eng, _, client = build_env(legacy_db)
    try:
        register_and_login(client, name="First User", email="first@example.com")
        assert client.get("/devices").json() == []
        assert client.get("/devices/DEV-001").status_code == 404

        # Sequence counter preserved -> new device gets DEV-002!
        new_dev = client.post(
            "/devices",
            json={"name": "New Cam", "device_type": "Smart Camera", "location": "Gate", "reporting_interval": 30},
            headers=SAME_ORIGIN,
        )
        assert new_dev.status_code == 201
        assert new_dev.json()["device_id"] == "DEV-002"
    finally:
        app.dependency_overrides.clear()
        eng.dispose()


# Milestone 4.1 Regression Tests — Validation Error Sanitization (no secret echoing)
def test_validation_errors_never_echo_short_or_long_passwords(env):
    _, _, _, client = env

    short_pw = "tiny-pw-xyz"
    r_short = client.post(
        "/auth/register",
        json={"name": "Alice", "email": "alice@example.com", "password": short_pw},
    )
    assert r_short.status_code == 422
    assert short_pw not in r_short.text
    assert "input" not in r_short.json()["detail"][0]
    assert r_short.json()["detail"][0]["loc"] == ["body", "password"]
    assert r_short.json()["detail"][0]["type"] == "string_too_short"
    assert "15" in r_short.json()["detail"][0]["msg"]

    long_pw = "SuperSecretPhrase!-" * 9  # 171 chars (> 128)
    r_long = client.post(
        "/auth/register",
        json={"name": "Alice", "email": "alice@example.com", "password": long_pw},
    )
    assert r_long.status_code == 422
    assert "SuperSecretPhrase" not in r_long.text
    assert "input" not in r_long.json()["detail"][0]
    assert r_long.json()["detail"][0]["loc"] == ["body", "password"]
    assert r_long.json()["detail"][0]["type"] == "string_too_long"


def test_validation_errors_never_echo_login_passwords_or_secrets(env):
    _, _, _, client = env

    long_login_pw = "MySecretLoginPass-" * 10
    r_login = client.post(
        "/auth/login",
        json={"email": "alice@example.com", "password": long_login_pw},
    )
    assert r_login.status_code == 422
    assert "MySecretLoginPass" not in r_login.text
    assert "input" not in r_login.json()["detail"][0]
    assert r_login.json()["detail"][0]["loc"] == ["body", "password"]

    # Extra forbidden secret field in auth payload
    r_extra = client.post(
        "/auth/register",
        json={
            "name": "Alice",
            "email": "alice@example.com",
            "password": VALID_PASS,
            "csrf_token": "secret-csrf-value-999",
            "session_token": "secret-session-value-888",
        },
    )
    assert r_extra.status_code == 422
    assert "secret-csrf-value-999" not in r_extra.text
    assert "secret-session-value-888" not in r_extra.text
    assert VALID_PASS not in r_extra.text
    for err in r_extra.json()["detail"]:
        assert "input" not in err
        assert "type" in err and "loc" in err and "msg" in err

    # Malformed raw JSON containing a password string
    r_malformed = client.post(
        "/auth/login",
        content='{"email":"a@b.com","password":"raw-broken-json-secret"',
        headers={"Content-Type": "application/json"},
    )
    assert r_malformed.status_code == 422
    assert "raw-broken-json-secret" not in r_malformed.text
    assert "input" not in r_malformed.json()["detail"][0]

