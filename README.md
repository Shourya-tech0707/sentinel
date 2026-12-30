# SENTINEL

### **Monitor. Detect. Alert. Protect.**

![Python](https://img.shields.io/badge/Python-3.14-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.169-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.1-D71F00?logo=sqlalchemy&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-Local_DB-003B57?logo=sqlite&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit--learn-1.10-F7931E?logo=scikitlearn&logoColor=white)
![Mosquitto](https://img.shields.io/badge/Mosquitto-MQTT_3.1.1-3C5280?logo=eclipsemosquitto&logoColor=white)

[Open SENTINEL](https://sentinel-production-49e77e38.up.railway.app/) &middot; [Optional browser demo](https://shourya-tech0707.github.io/sentinel/) · [Run the full project](#installation--setup-windows-powershell) · [Evaluation report](ai_engine/models/evaluation_report.json)

![SENTINEL demo showing priority alerts and connected devices](docs/screenshots/overview.png)

[Device registry](docs/screenshots/devices.png) &middot; [Alert details](docs/screenshots/alerts.png) &middot; [Activity charts](docs/screenshots/analytics.png)

SENTINEL tracks five simulated IoT devices. A user can see when a device stops reporting, investigate unusual readings and acknowledge or resolve an alert. A camera sending more data than usual, for example, can prompt the user to check for unexpected streaming.

**Choose a version**

- The hosted app uses FastAPI and persistent SQLite storage. Create a new account to register devices. Under **My Devices**, add a device, open **Explore Device** and choose **Normal reading** or **Unusual reading**. Each click sends one synthetic event through a private Mosquitto broker for analysis. The reading is stored in your account and may trigger an alert. Devices return to offline after reporting stops. The hosted broker has no public hardware endpoint. For the full monitoring pipeline, follow the local setup below.

- The GitHub Pages demo runs in your browser with sample data. Use fictional details. The files at the repository root keep this earlier demo available.
- The full project runs locally. React talks to FastAPI, Mosquitto carries authenticated readings, and SQLite stores device and alert history. The simulator and models run without physical hardware.

The simulator produces synthetic readings. An alert suggests something to investigate. It does not establish that an attack occurred.

## Key Features

- **Dual Operating Modes**
  - **Authenticated Account Mode:** FastAPI + SQLite persistence, Argon2id password hashing, HttpOnly session cookies, CSRF protection, owner-scoped devices, live MQTT telemetry, ML anomaly detection, explainable alerts, and full-window SQLite analytics.
  - **Demo Mode (`Explore Demo`):** Standalone browser-side IndexedDB simulation with interactive controls and optional 30-day sample analytics history—completely separated from registered accounts.
- **Per-Device Authenticated MQTT Ingestion:** Unique username, password, client ID, and write-only topic ACL per simulator device via Eclipse Mosquitto, with bounded exponential backoff recovery (`1, 2, 4, 8, 15s`) and duplicate `event_id` rejection.
- **Hybrid AI + Rule-Based Anomaly Detection (`iforest-2.0.0`):**
  - Separate unsupervised ML models per device type (`Isolation Forest` for continuous sensors, `One-Class SVM` for discrete `Smart Lock` access counts)
  - Transparent threshold rule checks evaluated independently from ML
  - Honest `Analysis unavailable` handling—missing models or invalid inputs are **never** silently labelled normal
- **Explainable Risk Assessment & Alert Lifecycle:**
  - Low / Medium / High / Unknown risk classification (isolated ML-only blips stay Low to reduce noise)
  - 300-second deduplication cooldown, renewed high-risk alerts after resolution, escalation alerts for acknowledged incidents, and 3-normal-reading recovery
- **Interactive Dashboard & Analytics:**
  - Real-time monitoring status strip (`Backend unavailable`, `MQTT disabled`, `MQTT error`, `MQTT connecting`, `MQTT disconnected`, `Waiting for telemetry`, `Monitoring active`)
  - Responsive device management (grid/list views, search, filters, sorting, add/edit/remove modals, three-dot action menus)
  - Slide-out device telemetry drawer with exact device-type units, AI analysis card, expandable raw scores, recent reading history, and related security incidents
  - Server-side paginated Security Alerts (`Load More` with >200-alert refresh preservation & synchronized filter state)
  - SQLite-aggregated Recharts analytics (activity over time, alert severity donut, device health/power breakdown, most affected devices, alert frequency trend, 7×24 activity heatmap, CSV export, printable report)
  - Logical concentric radial device visualization
  - Light & Dark glassmorphism themes with interactive Liquid Aurora + Magnetic Waves canvas background

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 8, React Router 7, Recharts 3, Canvas 2D, CSS Variables (Light/Dark) |
| **Backend API** | Python 3.14, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.x, SQLite |
| **Auth & Security** | Argon2id (`argon2-cffi` / `pwdlib`), HttpOnly DB-backed sessions, CSRF tokens, login rate limiting, owner-scoped queries |
| **Messaging** | Eclipse Mosquitto 2.1.4 (local broker, ACL-enforced), Eclipse Paho MQTT 2.2.0 |
| **AI / ML Engine** | scikit-learn 1.10 (`IsolationForest`, `OneClassSVM`, `StandardScaler`), NumPy 2.6, Joblib 1.6 |
| **IoT Simulator** | Pure Python virtual devices with deterministic seeded modes (`normal`, `abnormal`, `offline`, recovery) |
| **Testing & Lint** | pytest (backend, AI, MQTT, simulator), Node native test runner (`node --test`), Oxlint |

---

## System Architecture

```mermaid
flowchart TD
    Devices[Five simulated devices] -->|Authenticated MQTT| Broker[Mosquitto]
    Broker --> Validate[Check topic, identity and reading]
    Validate -->|Valid| Models[Device model and rules]
    Validate -->|Invalid| Reject[Reject reading]
    Models --> Risk[Assess risk and group alerts]
    Risk --> Store[(SQLite)]
    Store <--> API[FastAPI]
    API <--> Dashboard[React dashboard]
```

### Data Flow

1. **Telemetry Generation:** Each virtual device publishes JSON telemetry every 5 seconds using its own unique MQTT username/password strictly to `sentinel/devices/DEV-00X/telemetry`.
2. **Broker Authorization:** Mosquitto verifies credentials against hashed `mqtt/passwd` and enforces write-only per-device topics via `mqtt/acl.local`.
3. **Ingestion & Validation:** FastAPI's background subscriber (`sentinel_sub`) validates payload schema, confirms `topic device_id == payload device_id`, checks the explicit `backend/device_mappings.local.json`, resolves ownership strictly from SQLite, and rejects duplicate `event_id`s.
4. **Detection & Persistence:** Accepted readings are persisted in `telemetry_events`. The `AnomalyDetector` scores the reading with the device type's ML model plus transparent rules and stores results 1-to-1 in `telemetry_detections`.
5. **Risk & Alerts:** Explainable risk assessment evaluates ML verdicts, rule triggers, severity, and recent suspicious history, creating/updating deduplicated `security_alerts` and updating device `status`, `risk_level`, and `last_seen`.
6. **Dashboard Updates:** The React app polls `/health`, `/telemetry/summary`, `/alerts`, and `/alerts/summary` every 5s and `/telemetry/analytics` every 20s (pausing when the tab is hidden, aborting obsolete requests, and never leaking state across accounts).

---

## Project Folder Structure

```text
SENTINEL/
├── frontend/               # React 19 + Vite 8 web application
│   ├── src/
│   │   ├── animations/     # Interactive Liquid Aurora + Magnetic Waves engine
│   │   ├── components/     # Dashboard, devices, analytics, settings, nav, logo
│   │   ├── context/        # Per-profile theme & accessibility preferences
│   │   ├── data/           # Demo profiles, simulated templates, analytics helpers
│   │   ├── hooks/          # useBackendDevices, useBackendMonitoring, useDeviceSimulation
│   │   ├── pages/          # Intro, Home, About, Devices, Login, Dashboard
│   │   ├── services/       # apiClient, authService, deviceService, telemetryService, alertService
│   │   └── styles/         # Modular CSS + light/dark themes
│   └── tests/              # Node test runner regression & B11/B12 integration tests
├── backend/                # FastAPI REST API + SQLAlchemy + SQLite
│   ├── database/           # Connection setup & local SQLite DB (ignored by Git)
│   ├── models/             # User, Session, Device, TelemetryEvent, TelemetryDetection, SecurityAlert
│   ├── routes/             # auth, devices, telemetry, alerts
│   ├── schemas/            # Pydantic v2 request/response contracts
│   ├── security/           # Argon2id hashing, HttpOnly sessions, CSRF, rate limiter
│   ├── services/           # device, telemetry, mqtt_ingestion, device_status, risk_assessment, alert
│   ├── tests/              # Automated pytest suite (isolated temporary SQLite DBs)
│   ├── device_mappings.example.json
│   └── requirements.txt
├── ai_engine/              # Local unsupervised ML + rule-based detection (v2.0.0)
│   ├── models/             # Trained .joblib artifacts & evaluation_report.json
│   ├── tests/              # AI unit & long-run FPR regression tests
│   └── requirements.txt
├── mqtt/                   # Mosquitto config, ACL templates, auth & mapping helpers
│   ├── tests/              # Unit & opt-in live broker integration tests
│   └── requirements.txt
├── iot_simulator/          # Independent 5-device Python virtual IoT simulator
│   ├── devices/            # Camera, Lock, Temperature, Energy Meter, Industrial Sensor
│   └── tests/              # Simulator unit tests
├── scripts/
│   └── start_sentinel_local.ps1   # Safe Windows demo launcher (port & duplicate checks)
├── docs/
│   └── screenshots/        # Reserved for future real application screenshots
└── .gitignore              # Excludes secrets, DBs, venvs, node_modules, local mappings
```

---

## Supported IoT Devices

| Simulator ID | Device Type | Telemetry Readings & Units | ML Model (`iforest-2.0.0`) |
| --- | --- | --- | --- |
| `DEV-001` | **Smart Camera** | `data_transfer_kb` (KB), `cpu_usage_percent` (%), `temperature_c` (°C), `motion_detected` | `DeviationFeatureTransformer + IsolationForest` |
| `DEV-002` | **Smart Lock** | `battery_percent` (%), `lock_state`, `successful_access_count`, `failed_access_count` | `StandardScaler + OneClassSVM (RBF)` |
| `DEV-003` | **Temperature Sensor** | `temperature_c` (°C), `humidity_percent` (%), `battery_percent` (%) | `DeviationFeatureTransformer + IsolationForest` |
| `DEV-004` | **Smart Energy Meter** | `voltage_v` (V), `current_a` (A), `power_w` (W), `energy_kwh` (kWh) | `DeviationFeatureTransformer + IsolationForest` |
| `DEV-005` | **Industrial Sensor** | `vibration_mm_s` (mm/s), `temperature_c` (°C), `operating_load_percent` (%) | `DeviationFeatureTransformer + IsolationForest` |

---

## AI / ML Methodology (`iforest-2.0.0`)

- **Training:** Normal-only synthetic readings (`4,000` samples per device type, `TRAIN_SEED=100`) combining short, medium, and long continuous episodes `(80, 250, 600, 1000)` so models cover full bounded random-walk envelopes without learning startup stubs.
- **Feature Selection:**
  - Monotonic/depleting counters (`energy_kwh`, `battery_percent`) and categorical/boolean fields (`lock_state`, `motion_detected`) are **excluded** from unsupervised ML inputs to prevent normal battery drain from flooding false positives. Low battery (`< 15%` on `Smart Lock`) remains monitored by explicit rules.
  - Continuous sensors use `DeviationFeatureTransformer` (`|z_i|`, `L2_norm(z)`, `max(|z|)`) followed by `IsolationForest(n_estimators=150, contamination=0.005, random_state=42)`.
  - `Smart Lock` uses `StandardScaler` + `OneClassSVM(kernel="rbf", nu=0.005, gamma=0.5)` because its stationary access counts (`{0, 1}`) are low-cardinality discrete integers where tree isolation cannot extrapolate past `1`.
- **Rule-Based Layer:** Transparent threshold checks (`ai_engine/rules.py`) run independently from ML and report `ml+rule`, `ml`, `rule`, `none`, or `unavailable`.
- **No Mode Leakage / No Fake Confidence:** Simulator mode labels are never passed to ML models, and raw outlier scores are never disguised as confidence percentages.

See [`ai_engine/README.md`](ai_engine/README.md) for complete training details.

---

## Authentication & Access Control

- **Passwords:** Hashed with **Argon2id** (never stored in plaintext; never echoed in HTTP 422 validation responses thanks to custom sanitized error handling).
- **Sessions:** Server-managed, database-backed random session tokens stored in `HttpOnly`, `SameSite` cookies—never in `localStorage`.
- **CSRF Protection:** State-changing endpoints (`POST`, `PATCH`, `DELETE`) require matching readable `sentinel_csrf` cookie + `X-CSRF-Token` header.
- **Account Isolation:** `owner_id` is always derived from the authenticated session; accessing another user's device, telemetry, or alert returns `404`.
- **MQTT Isolation:** Each virtual device holds its own random broker password and write-only ACL limited strictly to its own topic; `sentinel_sub` has read-only access.

---

## Installation & Setup (Windows PowerShell)

### Prerequisites
- **Python 3.14** (or 3.12+)
- **Node.js 20.19+ on the 20.x line, or 22.12 and newer** and `npm`
- **Eclipse Mosquitto 2.x** (default path: `C:\Program Files\mosquitto\mosquitto.exe`)

### 1. Clone & Create Python Virtual Environment
```powershell
git clone https://github.com/Shourya-tech0707/sentinel.git
cd sentinel
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt -r ai_engine\requirements.txt -r mqtt\requirements.txt
```

### 2. Install Frontend Dependencies
```powershell
npm.cmd ci --prefix frontend
```

### 3. Train the five models locally
```powershell
.\backend\.venv\Scripts\python.exe -m ai_engine.train
.\backend\.venv\Scripts\python.exe -m ai_engine.evaluate
```

The repository includes the evaluation report. Training generates the five local model files. Rerun evaluation to reproduce the metrics.

### 4. Configure Local MQTT Authentication (Never Prints Passwords)
```powershell
.\backend\.venv\Scripts\python.exe -m mqtt.setup_device_auth
```
This creates Git-ignored `mqtt/.env`, `mqtt/acl.local`, and hashed `mqtt/passwd`.

### 5. Create Your Account, Register Devices & Map Simulator IDs
1. Start FastAPI and React (without simulator yet):
   ```powershell
   powershell -File scripts\start_sentinel_local.ps1
   ```
2. Open http://127.0.0.1:5173/, register an account, and add devices in **My Devices**.
3. Run the safe read-only interactive mapping helper (explicitly select your account and matching devices):
   ```powershell
   .\backend\.venv\Scripts\python.exe -m mqtt.setup_device_mappings
   ```
   *(Alternatively, copy `backend\device_mappings.example.json` to `backend\device_mappings.local.json` and edit it manually.)*

4. **Restart FastAPI after mapping.** The first launch started it with MQTT disabled. Press Ctrl+C in the FastAPI terminal, let it stop, then use the launcher below with `-StartSimulator`. An already-running backend on port 8000 will be skipped.
5. Check [backend health](http://127.0.0.1:8000/health). Look for `"mqtt": "connected"` and `"database": "connected"`. Return to My Devices and wait for the next refresh.

## Windows Startup, Simulator & Shutdown Commands

### Recommended One-Command Launcher
```powershell
# Inspect prerequisites & ports without launching windows:
powershell -File scripts\start_sentinel_local.ps1 -DryRun -StartSimulator

# Launch Mosquitto + FastAPI + React + 5-device Simulator (prevents duplicates & port conflicts):
powershell -File scripts\start_sentinel_local.ps1 -StartSimulator
```

### Manual simulator commands

Choose one command at a time. Stop any existing simulator with Ctrl+C first so that two publishers do not compete for the same device identity. The default interval is five seconds.
```powershell
# Normal continuous telemetry (all 5 devices)
.\backend\.venv\Scripts\python.exe -m iot_simulator.main --mqtt --stream --mode normal

# Abnormal activity on one device (e.g., Temperature Sensor DEV-003)
.\backend\.venv\Scripts\python.exe -m iot_simulator.main --mqtt --stream --device DEV-003 --mode abnormal

# Simulate device disconnection
.\backend\.venv\Scripts\python.exe -m iot_simulator.main --mqtt --stream --device DEV-003 --mode offline

# Interactive menu (live normal / abnormal / offline / restore controls)
.\backend\.venv\Scripts\python.exe -m iot_simulator.main --mqtt
```

### Shutdown
Press **`Ctrl+C`** in each opened SENTINEL PowerShell window (`Mosquitto`, `FastAPI`, `Frontend`, `IoT Simulator`).

---

## API Documentation Overview

When FastAPI is running, interactive Swagger UI is available at http://127.0.0.1:8000/docs.

| Group | Endpoints |
| --- | --- |
| **General** | `GET /`, `GET /health` (DB + MQTT status) |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| **Devices** | `GET /devices`, `GET /devices/summary`, `GET /devices/{id}`, `POST /devices`, `PATCH /devices/{id}`, `DELETE /devices/{id}` |
| **Telemetry** | `GET /telemetry/summary`, `GET /telemetry/analytics`, `GET /devices/{id}/telemetry/latest`, `GET /devices/{id}/telemetry/summary`, `GET /devices/{id}/telemetry` |
| **Alerts** | `GET /alerts` (`status=unresolved\|active\|acknowledged\|resolved`), `GET /alerts/summary`, `GET /alerts/{alert_id}`, `PATCH /alerts/{alert_id}/acknowledge`, `PATCH /alerts/{alert_id}/resolve` |

---

## Testing Instructions

The backend suite uses temporary SQLite databases. Run the optional live broker tests only on a dedicated test broker with the normal simulator and ingestion service stopped.

```powershell
# Backend API, auth, telemetry, alerts, analytics & B12 E2E pipeline tests
.\backend\.venv\Scripts\python.exe -m pytest backend\tests -v

# AI Engine, MQTT unit tests & IoT Simulator tests
.\backend\.venv\Scripts\python.exe -m pytest ai_engine\tests mqtt\tests iot_simulator\tests -v

# Optional live Mosquitto broker integration tests (requires Mosquitto running)
$env:SENTINEL_RUN_REAL_MQTT_TESTS = "1"
.\backend\.venv\Scripts\python.exe -m pytest mqtt\tests -v
Remove-Item Env:SENTINEL_RUN_REAL_MQTT_TESTS

# Frontend unit/integration tests, lint & production build
npm.cmd test --prefix frontend
npm.cmd run lint --prefix frontend
npm.cmd run build --prefix frontend
```

---

## Actual Evaluation Results (`iforest-2.0.0`)

Measured on **synthetic simulator telemetry only** across **10 independent unseen seeds × 600 continuous normal readings + 200 abnormal readings** per device (`30,000` normal + `10,000` abnormal total):

| Device Type | Estimator | Post-50 Normal ML FPR | All-Normal ML FPR | Recovery Post-Restore FPR | ML Recall | Precision | F1 Score | Confusion Matrix (`TN/FP/FN/TP`) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Smart Camera** | Isolation Forest | **0.00%** | 2.12% | 4.25% | **100.0%** | 0.9403 | 0.9692 | `5873 / 127 / 0 / 2000` |
| **Smart Lock** | One-Class SVM | **0.00%** | 0.00% | 0.00% | **100.0%** | 1.0000 | 1.0000 | `6000 / 0 / 0 / 2000` |
| **Temperature Sensor** | Isolation Forest | **2.55%** | 2.33% | 1.00% | **100.0%** | 0.9346 | 0.9662 | `5860 / 140 / 0 / 2000` |
| **Smart Energy Meter** | Isolation Forest | **2.11%** | 2.02% | 4.25% | **100.0%** | 0.9430 | 0.9706 | `5879 / 121 / 0 / 2000` |
| **Industrial Sensor** | Isolation Forest | **0.02%** | 0.07% | 0.00% | **100.0%** | 0.9980 | 0.9990 | `5996 / 4 / 0 / 2000` |

**How to read these results.** FPR is the share of normal readings flagged as unusual. The post-50 column excludes the first 50 readings of each run. The all-normal column includes them. The confusion matrix lists true negatives, false positives, false negatives and true positives in that order.

Results depend on the simulator seed. A separate temperature sensor check using base seeds 42 and 73200 through 73208 flagged 686 of 5,500 normal readings after warm-up (12.47%). The controlled examples above are easier to separate than real-world events may be.

### Separate short-episode test (`TEST_SEED=77777`, 200 normal + 100 abnormal)
- `Smart Camera`: 5.0% FPR, 100% recall
- `Smart Lock`: 0.0% FPR, 100% recall
- `Temperature Sensor`: 0.0% FPR, 100% recall
- `Smart Energy Meter`: 12.0% FPR, 100% recall
- `Industrial Sensor`: 10.5% FPR, 100% recall

---

## Known Limitations

- **Synthetic Data Only:** Models are trained and evaluated exclusively on bounded random-walk readings from `iot_simulator/`, not physical IoT sensors. Real-world deployments require collecting and validating baseline telemetry from actual hardware.
- **Temperature Sensor False Positives:** Because `Temperature Sensor` operates with gradual bounded random walks (`20.0–29.5°C` × `42–66%`), borderline combinations near the outer normal corners still produce a **2.55% post-50 ML false-positive rate** (`140 / 5,500` readings after excluding the first 50 of each run). Isolated single-reading ML-only flags are intentionally kept at `low` risk by `risk_assessment.py` to avoid alert fatigue.
- **Startup-Window Variance:** On short 200-step episodes (`TEST_SEED=77777`), `Smart Energy Meter` (12.0%) and `Industrial Sensor` (10.5%) exhibit elevated startup FPRs compared with long continuous runs (~2.1% and 0.02%).
- **Local Development Transport:** Local Mosquitto runs plaintext MQTT 3.1.1 bound strictly to `127.0.0.1:1883`. TLS/mTLS client certificates are required before exposing a broker beyond localhost.
- **No Physical Actuation or External Notifications:** SENTINEL does not physically shut down/isolate real devices and does not send email/SMS alerts.
- **Triggered Rules Column:** `telemetry_detections` stores `rule_anomaly`, `ml_anomaly`, and a plain-English `explanation` string rather than a separate normalized `triggered_rules` array column.
- **Lint Notes:** 10 non-blocking React warnings remain (Fast Refresh exports in `PreferencesContext.jsx`, exit-animation latches in drawers, and demo isolation reset guard) to preserve smooth animations and stability.

---

## Future Improvements

- Add TLS/mTLS encryption for MQTT beyond local loopback development
- Replace local SQLite with PostgreSQL / TimescaleDB for multi-worker deployments
- Store per-device adaptive baselines and train on real hardware telemetry datasets
- Persist structured `triggered_rules` JSON alongside detection explanations
- Add WebSocket or Server-Sent Events (SSE) push updates as an option alongside polling
- Add optional email/push notification channels and real screenshot gallery inside `docs/screenshots/`
- Complete optional Hindi localization using preserved translation dictionaries
