> Historical development notes. For the current installation steps and evaluation results, see the [project README](README.md).

# SENTINEL — Local Frontend & Backend Integration Guide (Milestone 5)

Beginner-friendly guide to how the **React + Vite** frontend connects to the **FastAPI + SQLite** backend during **local development and testing**.

> **Local Development Only:** Nothing is deployed, committed, or pushed. The publicly deployed GitHub Pages demo remains completely separate.

---

## 1. Integrated Architecture

```text
Browser (http://127.0.0.1:5173)
  │
  ├── Explore Demo Mode ──► Browser IndexedDB (sample devices, simulated alerts, Analytics, Demo Controls)
  │                          Never calls FastAPI auth/device endpoints.
  │
  └── Registered Account Mode ──► fetch('/api/...')
                                    │
                                    ▼
                        Vite Dev Proxy (frontend/vite.config.js)
                        Strips /api prefix, keeps origin http://127.0.0.1:5173
                        changeOrigin: false (preserves HttpOnly cookies & CSRF checks)
                                    │
                                    ▼
                        FastAPI v0.4.0 (http://127.0.0.1:8000)
                        Argon2id auth • HttpOnly session cookie • CSRF guard • Rate limiter
                                    │
                                    ▼
                        SQLite (backend/database/sentinel.db)
                        users • sessions • devices (owner_id FK) • device_id_sequence
```

### Why the Vite Proxy Matters
Because requests go to `http://127.0.0.1:5173/api/...`, the browser treats them as **same-origin**. That lets FastAPI's `HttpOnly` session cookie (`sentinel_session`), readable CSRF cookie (`sentinel_csrf`), and `Origin`/`Referer` allow-list work seamlessly without loosening backend CORS or cookie security.

---

## 2. Frontend API Service Layer

All backend communication lives in `frontend/src/services/` and uses the browser's built-in `fetch` API (no extra libraries):

| File | Responsibility |
| --- | --- |
| `frontend/src/services/apiClient.js` | Centralized `fetch` wrapper (`credentials: 'include'`, `12s` `AbortController` timeout, `X-CSRF-Token` header on `POST`/`PUT`/`PATCH`/`DELETE` read from `sentinel_csrf` cookie, friendly errors for `401/403/404/409/422/429/503`/network/timeout, zero `localStorage` tokens, zero secret logging). |
| `frontend/src/services/authService.js` | Wrappers for `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, and `POST /auth/logout`. |
| `frontend/src/services/deviceService.js` | Wrappers for `GET /devices`, `GET /devices/summary`, `GET /devices/{id}`, `POST /devices`, `PATCH /devices/{id}`, `DELETE /devices/{id}`, plus `mapBackendDeviceToUi()` converting backend `snake_case` responses into honest UI objects. |
| `frontend/src/hooks/useBackendDevices.js` | Authoritative React state for registered account devices. Refreshes list + summary after CRUD, clears state on account switch/logout, redirects on `401`, and triggers toast notifications. |

### Environment Configuration
`frontend/.env.example` documents the single non-sensitive variable:

```env
VITE_API_BASE_URL=/api
```

Copy it to `frontend/.env.local` only if you need to override the base URL locally. Never put passwords, secrets, or tokens in frontend `.env` files.

---

## 3. Authentication & Device Data Flows

### Authentication Flow (Registered Accounts)
1. **Register (`POST /api/auth/register`):** Sends `{ name, email, password }` (15–128 chars, spaces/Unicode allowed). On `201 Created`, redirects to Sign In so the user signs in cleanly.
2. **Sign In (`POST /api/auth/login`):** FastAPI verifies the Argon2id hash, creates a row in `sessions` (SHA-256 hash only), and sets the `HttpOnly` `sentinel_session` cookie + readable `sentinel_csrf` cookie.
3. **Session Check (`GET /api/auth/me`):** On page load, `App.jsx` checks `/api/auth/me`. It never silently falls back to Demo Mode if the backend is down — instead it shows a retry banner.
4. **Sign Out (`POST /api/auth/logout`):** Sends `X-CSRF-Token`, revokes the server session, clears cookies, and resets React state. `<DashboardPage>` is keyed by `${authMode}-${profile.email}` so switching accounts cannot leak stale data.

### Device CRUD Flow & Honest Defaults
- **Create (`POST /api/devices`):** Sends only `{ name, device_type, location, reporting_interval }`. FastAPI assigns `owner_id` from the session and generates `device_id` (`DEV-XXX`). Extra/system-managed fields are never sent.
- **Update (`PATCH /api/devices/{id}`):** Updates user-editable fields (`name`, `device_type`, `location`, `reporting_interval`).
- **Delete (`DELETE /api/devices/{id}`):** Deletes the device owned by the signed-in user after confirmation.
- **Honest UI Mapping:** New backend devices have no live telemetry yet, so the UI displays:
  - `status: "offline"` → **Offline**
  - `health: "unknown"` → **Awaiting data** (kept separate from `Healthy` in Analytics charts)
  - `risk_level: "unknown"` → **Not assessed**
  - `last_seen: null` → **No activity yet**

---

## 4. Demo Mode vs. Registered Account Mode

| Feature | Explore Demo (`demo`) | Registered Account (`backend`) |
| --- | --- | --- |
| Storage | Browser IndexedDB | FastAPI + SQLite (`sentinel.db`) |
| Authentication | Local demo profile (`sessionStorage` flag) | Real Argon2id + `HttpOnly` cookie + CSRF |
| Sample devices / fake alerts | Yes (for exploration) | **No** (starts empty, honest zero states) |
| Device CRUD | Local simulated state | Persistent owner-scoped REST API |
| Lifecycle buttons (`Turn On`, `Restart`, etc.) | Available (simulated) | Hidden/disabled until telemetry exists |
| `Demo Controls` toggle & `Load Sample History` | Available | Hidden |
| Analytics charts | Driven by demo/simulated events | Driven only by real backend devices (empty until telemetry exists) |
| Display name editing | Editable in Settings | Read-only (matches backend profile) |

---

## 5. Starting Both Servers (Windows PowerShell)

Open **two separate PowerShell terminals** at the `SENTINEL` project root:

**Terminal 1 — FastAPI Backend (`http://127.0.0.1:8000`):**
```powershell
.\backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload
```

**Terminal 2 — React + Vite Frontend (`http://127.0.0.1:5173`):**
```powershell
npm.cmd run dev --prefix frontend
```

Open **`http://127.0.0.1:5173`** in your browser.
- Swagger UI (backend only): `http://127.0.0.1:8000/docs`
- Backend health via Vite proxy: `http://127.0.0.1:5173/api/health`

---

## 6. Testing & Verification Commands

```powershell
# Frontend unit tests
npm.cmd test --prefix frontend

# Frontend lint check
npm.cmd run lint --prefix frontend

# Frontend production build check
npm.cmd run build --prefix frontend

# Backend isolated pytest suite (never modifies sentinel.db)
.\backend\.venv\Scripts\python.exe -m pytest backend\tests -v
```

---

## 7. Known Limitations

- **No live IoT telemetry yet:** Registered backend devices stay `offline` / `Awaiting data` / `Not assessed` until MQTT/HTTP telemetry ingestion is added in a future milestone.
- **No backend alerts, analytics history, or profile-update endpoint yet:** Alerts, time-series events, and display-name updates are not persisted on FastAPI v0.4.0.
- **In-memory login rate limiter:** Resets when Uvicorn restarts and applies per worker process.
- **HTTP localhost cookies:** `SENTINEL_COOKIE_SECURE` defaults to `false` for `http://127.0.0.1`. Set `SENTINEL_COOKIE_SECURE=true` and `SENTINEL_ALLOWED_ORIGINS` before any HTTPS deployment.
- **Pre-existing non-blocking warnings:** Starlette `TestClient` emits a deprecation notice for `httpx` (recommending `httpx2`), and `oxlint` reports non-blocking advisories (`0 errors`).
