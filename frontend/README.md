# SENTINEL Frontend (React + Vite)

React 19 + Vite 8 web interface for the **SENTINEL** AI-powered IoT security monitoring platform.

See the root [`README.md`](../README.md) for full architecture, setup, startup, and testing instructions.

## Quick Commands

Run from the `SENTINEL` project root:

```powershell
# Install dependencies
npm.cmd install --prefix frontend

# Start local dev server (proxies /api/* to http://127.0.0.1:8000)
npm.cmd run dev --prefix frontend

# Run automated frontend unit & integration tests
npm.cmd test --prefix frontend

# Run lint checks (Oxlint)
npm.cmd run lint --prefix frontend

# Build production bundle
npm.cmd run build --prefix frontend
```

## Notes

- Supports **Authenticated Account Mode** (connected to FastAPI + SQLite + MQTT/AI/Alerts) and **Demo Mode** (`Explore Demo`, isolated IndexedDB simulation).
- Copy `frontend/.env.example` to `frontend/.env.local` only if overriding `VITE_API_BASE_URL` (default `/api`).
- Theme preference (Light / Dark) and accessibility settings are stored per profile.
