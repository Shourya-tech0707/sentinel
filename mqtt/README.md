# SENTINEL — Local MQTT & Individual Device Authentication (Milestone B8)

Local MQTT communication connecting SENTINEL's virtual IoT simulator (`iot_simulator/`) to a standalone Python subscriber (`mqtt/subscriber.py`) and the FastAPI ingestion service (`backend/services/mqtt_ingestion.py`) via **Eclipse Mosquitto 2.1.4** and **Eclipse Paho MQTT 2.2.0**.

> **Local Development Only:** Binds strictly to `127.0.0.1:1883` with anonymous access disabled. Every device has its **own unique MQTT username, password, client ID, and topic-level write-only ACL**. Do **not** expose port 1883 publicly without TLS certificates.

---

## How Individual Device Authentication Works (B8)

| Identity | MQTT Username | Broker Permission (`mqtt/acl.local`) |
| --- | --- | --- |
| Backend subscriber | `sentinel_sub` | `read` only on `sentinel/devices/+/telemetry` |
| Smart Camera (`DEV-001`) | `sentinel_dev_001` | `write` only on `sentinel/devices/DEV-001/telemetry` |
| Smart Lock (`DEV-002`) | `sentinel_dev_002` | `write` only on `sentinel/devices/DEV-002/telemetry` |
| Temperature Sensor (`DEV-003`) | `sentinel_dev_003` | `write` only on `sentinel/devices/DEV-003/telemetry` |
| Smart Energy Meter (`DEV-004`) | `sentinel_dev_004` | `write` only on `sentinel/devices/DEV-004/telemetry` |
| Industrial Sensor (`DEV-005`) | `sentinel_dev_005` | `write` only on `sentinel/devices/DEV-005/telemetry` |

### Defense in Depth
1. **Unique credentials:** Each device logs into Mosquitto with its own random password (stored only in Git-ignored `mqtt/.env` and hashed inside `mqtt/passwd`).
2. **Broker ACLs:** Mosquitto blocks any device from publishing to another device's topic, and blocks `sentinel_sub` from publishing.
3. **Client identity binding:** `DeviceMqttPublisherRouter` + `MqttPublisher(bound_device_id=...)` reject unknown devices and identity mismatches before sending.
4. **Backend validation:** FastAPI verifies topic `device_id` == payload `device_id`, checks the explicit mapping file (`backend/device_mappings.local.json`), and resolves device ownership strictly from SQLite.

---

## Quick Setup on Windows (PowerShell)

Run from the `SENTINEL` project root:

```powershell
# Generate unique strong passwords for all 5 devices + subscriber,
# write mqtt/.env and mqtt/acl.local, and build hashed mqtt/passwd
# (never prints passwords!)
.\backend\.venv\Scripts\python.exe -m mqtt.setup_device_auth
```

To also rotate the subscriber password:
```powershell
.\backend\.venv\Scripts\python.exe -m mqtt.setup_device_auth --rotate-subscriber
```

All sensitive local files (`mqtt/.env`, `mqtt/passwd`, `mqtt/acl.local`, `backend/device_mappings.local.json`) are listed in `.gitignore`.

---

## Starting Each Component (3 PowerShell Terminals)

**Terminal 1 — Local Mosquitto Broker (`127.0.0.1:1883`):**
```powershell
& "C:\Program Files\mosquitto\mosquitto.exe" -c mqtt\mosquitto.conf -v
```

**Terminal 2 — Standalone Subscriber (OR FastAPI with ingestion enabled):**
```powershell
# Option A: Standalone subscriber
.\backend\.venv\Scripts\python.exe -m mqtt.subscriber

# Option B: FastAPI backend with MQTT ingestion (1 worker only)
$env:SENTINEL_MQTT_ENABLED = "true"
$env:SENTINEL_MQTT_DEVICE_MAPPINGS = "backend\device_mappings.local.json"
.\backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```

**Terminal 3 — Virtual IoT Simulator (per-device authenticated MQTT):**
```powershell
# All 5 devices, each authenticating with its own individual credentials
.\backend\.venv\Scripts\python.exe -m iot_simulator.main --mqtt --stream

# Single device only (loads only DEV-003 credentials)
.\backend\.venv\Scripts\python.exe -m iot_simulator.main --mqtt --device DEV-003 --stream

# Interactive menu with per-device MQTT publishing
.\backend\.venv\Scripts\python.exe -m iot_simulator.main --mqtt

# Console-only mode (no broker required)
.\backend\.venv\Scripts\python.exe -m iot_simulator.main --stream
```

Stop any component cleanly with **`Ctrl+C`**.

---

## Running Automated Tests

```powershell
# Mocked unit tests (MQTT + B8 device auth + simulator + backend + frontend)
.\backend\.venv\Scripts\python.exe -m pytest mqtt\tests -v
.\backend\.venv\Scripts\python.exe -m pytest iot_simulator\tests -v
.\backend\.venv\Scripts\python.exe -m pytest backend\tests -v
npm.cmd test --prefix frontend
```

With Mosquitto running, enable real-broker integration tests (including ACL spoofing denial & invalid-credential rejection):

```powershell
$env:SENTINEL_RUN_REAL_MQTT_TESTS = "1"
.\backend\.venv\Scripts\python.exe -m pytest mqtt\tests -v
Remove-Item Env:SENTINEL_RUN_REAL_MQTT_TESTS
```

---

## Troubleshooting

- **`Missing individual MQTT credentials for device ...`:** Run `.\backend\.venv\Scripts\python.exe -m mqtt.setup_device_auth` to populate `mqtt/.env`, `mqtt/acl.local`, and `mqtt/passwd`.
- **`Authentication rejected by broker`:** Restart Mosquitto so it reloads the latest `mqtt/passwd` and `mqtt/acl.local`.
- **Publishing to wrong topic fails silently / times out on QoS 1:** Mosquitto 2.x enforces ACLs by denying unauthorized publishes at the broker; check that the device's `device_id` matches its ACL rule in `mqtt/acl.local`.
- **Port 1883 already in use:** Inspect with `Get-NetTCPConnection -LocalPort 1883`.

---

## Limitations

- Uses plaintext loopback MQTT 3.1.1 for local development — TLS / mTLS client certificates are required before any network or production deployment.
- Connects to FastAPI's ML anomaly detection (`ai_engine/`, `iforest-2.0.0`), risk assessment, and alert services when `SENTINEL_MQTT_ENABLED=true` and `backend/device_mappings.local.json` is configured.
