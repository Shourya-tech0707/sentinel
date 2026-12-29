# SENTINEL Backend (Milestone B10 — Risk Assessment & Security Alerts)

FastAPI + SQLAlchemy 2.x + SQLite backend featuring server-managed **Argon2id** user accounts, **HttpOnly** opaque session cookies, **CSRF protection**, **owner-scoped IoT devices**, **per-device MQTT ingestion (B8)**, **Isolation Forest, One-Class SVM and explainable rules**, and **explainable risk assessment & deduplicated security alerts (B10)**.

> **Local Development Only:** Bound to `127.0.0.1:8000` (API) and `127.0.0.1:1883` (Mosquitto). MQTT ingestion is **disabled by default** (`SENTINEL_MQTT_ENABLED=false`) until explicitly enabled with a local device mapping file.

---

## Project Structure

```text
backend/
  main.py                       # FastAPI v0.5.0, lifespan init, DB + MQTT /health
  device_mappings.example.json  # Explicit local simulator -> registered device template
  database/
    connection.py               # SQLite engine, PRAGMA foreign_keys=ON, get_db()
    migrate_m4.py               # Safe M3 -> M4 migration with verified online backup
    migrate_m72.py              # Safe M4 -> M7.2 migration (adds telemetry_events)
    sentinel.db                 # Local SQLite DB (Git-ignored)
    backups/                    # Verified pre-migration backup copies (Git-ignored)
  models/
    user.py                     # users table
    session.py                  # sessions table (SHA-256 token_hash only)
    device.py                   # devices (owner_id FK) & device_id_sequence tables
    telemetry.py                # telemetry_events (event_id UNIQUE, FK devices.id CASCADE)
  schemas/
    auth.py                     # Auth schemas
    device.py                   # Device schemas
    telemetry.py                # Telemetry response schemas
  services/
    auth_service.py             # Account & session lifecycle
    device_service.py           # Owner-scoped device CRUD
    telemetry_service.py        # Explicit mapping, dedup, monotonic last_seen, queries
    device_status.py            # offline_timeout = max(15, reporting_interval * 3)
    mqtt_ingestion.py           # Bounded-queue background MQTT consumer (reuses mqtt/)
  routes/
    auth.py                     # /auth/*
    devices.py                  # /devices/*
    telemetry.py                # /devices/{id}/telemetry*, /telemetry/summary
  tests/
    test_auth.py
    test_devices.py
    test_telemetry_ingestion.py
```

---

## API Endpoints (`v0.6.0`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Welcome message & version (`0.6.0`) |
| `GET` | `/health` | Public | Live SQLite + MQTT state (`disabled` / `connecting` / `connected` / `disconnected` / `error`) |
| `POST` | `/auth/register` | Public | Create account (`201`, `409`, `422`) |
| `POST` | `/auth/login` | Public | Sign in & set `HttpOnly` cookie (`200`, `401`, `429`) |
| `GET` | `/auth/me` | Required | Current safe user profile (`200`, `401`) |
| `POST` | `/auth/logout` | Required + CSRF | Revoke session & clear cookies (`200`, `401`, `403`) |
| `GET` | `/devices` | Required | List **your** devices |
| `GET` | `/devices/summary` | Required | Summary counts for **your** devices |
| `GET` | `/devices/{id}` | Required | Get **your** device (`404` for others) |
| `POST` | `/devices` | Required + CSRF | Register device owned by you |
| `PATCH` | `/devices/{id}` | Required + CSRF | Update **your** device |
| `DELETE` | `/devices/{id}` | Required + CSRF | Remove **your** device (cascades telemetry rows) |
| `GET` | `/devices/{id}/telemetry/latest` | Required | Latest accepted telemetry or `has_telemetry: false` |
| `GET` | `/devices/{id}/telemetry` | Required | Paginated history (`limit` 1–200, `offset`, `start_time`, `end_time`) |
| `GET` | `/devices/{id}/telemetry/summary` | Required | Device reading count, first/last seen, status, interval |
| `GET` | `/telemetry/summary` | Required | Account-level telemetry & online/offline summary |
| `GET` | `/alerts` | Required | List **your** alerts (`?status=`, `?risk_level=`, `?device_id=`, `?limit=`, `?offset=`) |
| `GET` | `/alerts/summary` | Required | Active, acknowledged, resolved, and risk-level alert counts |
| `GET` | `/alerts/{alert_id}` | Required | Get **your** alert (`404` for others) |
| `PATCH` | `/alerts/{alert_id}/acknowledge` | Required + CSRF | Acknowledge an active alert (`409` if already resolved) |
| `PATCH` | `/alerts/{alert_id}/resolve` | Required + CSRF | Resolve an alert & recalculate device `risk_level` |

---

## Explainable Risk Assessment & Alert Policy (Milestone B10)

- **Risk levels:** `low`, `medium`, `high`, or `unknown` (when ML/monitoring data is unavailable — never silently treated as `low`).
- **False-positive protection:** Isolated ML-only anomalies are rated **`low`** (no alert spam). Repeated ML-only anomalies, rule triggers, or non-severe combined events raise **`medium`** alerts. **`high`** risk requires confirmed severe/repeated combined activity (or ≥ 4 recent suspicious readings).
- **Deduplication & cooldown:** Open alerts with the same `(device_id, alert_key)` within the 5-minute cooldown increment `occurrence_count` and escalate in place (`medium` → `high`) instead of flooding the dashboard.
- **Recovery:** After **3 consecutive normal readings**, `device.risk_level` recovers to `low` while historical unresolved alerts stay visible for manual review.
- **Safe migration:** Run `.\backend\.venv\Scripts\python.exe backend\database\migrate_b10.py backend\database\sentinel.db` (creates a verified backup inside `backend/database/backups/`).

---

## Explicit Local Device Mapping (Security Requirement)

Simulator IDs (`DEV-001`–`DEV-005`) are **never** automatically mapped to registered user accounts.

To opt in locally:
1. Copy `backend/device_mappings.example.json` → `backend/device_mappings.local.json` (Git-ignored).
2. Map each simulator source ID to a **registered** backend `device_id` and matching `device_type`.
3. Enable ingestion with environment variables:
   ```powershell
   $env:SENTINEL_MQTT_ENABLED = "true"
   $env:SENTINEL_MQTT_DEVICE_MAPPINGS = "backend\device_mappings.local.json"
   ```

*Ownership is always resolved from `devices.owner_id` (joined to active `users`). Unmapped devices, legacy unowned devices, inactive owners, and mismatched types are rejected. The local mapping links each authenticated publisher to a registered device.*

---

## Connectivity Formula & Timestamp Policy

- **Offline timeout:** `max(15 seconds, reporting_interval * 3)` (e.g., `5s` → `15s`, `30s` → `90s`).
- **Authoritative clock:** Backend receipt time (`received_at`) drives `last_seen` and online/offline transitions — never untrusted device clocks.
- **Monotonic `last_seen`:** Delayed/out-of-order events are stored safely without moving `last_seen` backwards.
- **Preserved states:** First valid telemetry sets `status = "online"` and the risk engine assesses the reading. Future `"isolated"` status is never overwritten.
- **Skew policy:** Device timestamps > 5 minutes in the future or > 7 days old are rejected.

---

## Safe Migration & Rollback (M4 → M7.2)

```powershell
.\backend\.venv\Scripts\python.exe backend\database\migrate_m72.py backend\database\sentinel.db
```

- Creates a verified SQLite online backup in `backend/database/backups/` before adding `telemetry_events` and indexes.
- **Rollback:** Stop Uvicorn and copy the verified backup back over `backend/database/sentinel.db`.

---

## Running Locally (Single Uvicorn Worker)

```powershell
# Terminal 1 — Mosquitto (127.0.0.1:1883)
& "C:\Program Files\mosquitto\mosquitto.exe" -c mqtt\mosquitto.conf -v

# Terminal 2 — FastAPI with MQTT ingestion enabled (run 1 worker only!)
$env:SENTINEL_MQTT_ENABLED = "true"
$env:SENTINEL_MQTT_DEVICE_MAPPINGS = "backend\device_mappings.local.json"
.\backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000

# Terminal 3 — Virtual IoT simulator publishing over MQTT
.\backend\.venv\Scripts\python.exe -m iot_simulator.main --mqtt --stream
```

*Single-process limitation:* Run Uvicorn with 1 worker (avoid `--reload` or multi-worker flags while MQTT ingestion is active) so only one subscriber connects to Mosquitto.

---

## Database Growth & Backup

- Five devices reporting every 5 seconds generate **86,400 rows/day** (~2.6M rows/month).
- Composite index `(device_id, received_at)` and `limit ≤ 200` pagination keep queries fast without loading full history into memory.
- No automatic pruning runs in M7.2; use `backup_database()` in `migrate_m72.py` for consistent online backups and plan retention archiving in a future milestone.
