> Historical development notes. For the current installation steps and evaluation results, see the [project README](README.md).

# SENTINEL — Frontend Test & Final Verification Report (Milestone 17)

**Generated:** 2026-12-21  
**Scope:** Frontend-only verification (`frontend/` — Vite + React 19, no backend, no MQTT, no ML, no deployment)

---

## 1. Executive Summary

| Check | Tool / Method | Result |
| --- | --- | --- |
| Automated unit tests | `npm.cmd test --prefix frontend` (`node --test`) | **PASS** — 16 / 16 tests passed (4 suites, 923 ms) |
| Static linting | `npm.cmd run lint --prefix frontend` (`oxlint`) | **PASS** — 0 errors, 14 warnings (72 files, 86 ms) |
| Production build | `npm.cmd run build --prefix frontend` (`vite build`) | **PASS** — 0 errors, 700 modules built (484 ms) |
| Timer / listener cleanup audit | PowerShell static regex scan across `src/` | **PASS** — 0 unmatched `addEventListener`, `setInterval`, or `requestAnimationFrame` |
| Regression audit | Static search across `src/` | **PASS** — Simulation Lab, Guided Demo, React Flow (`@xyflow/react`), multi-layout controls, language selector, and System Default UI remain removed |
| Live browser / E2E / Lighthouse | Chrome DevTools / browser subagent | **NOT EXECUTED** — Chrome remote debugging (`chrome://inspect/#remote-debugging`) is disabled in this environment |

> **Honesty note:** This report marks **only** executed checks as PASS. Manual/interactive browser tests, 8-viewport screenshots, and Lighthouse scores are explicitly listed under **Tests That Could Not Be Executed**.

---

## 2. Complete Feature Inventory

- **Interactive 6-second Bento Grid Intro** (`/`, gated by `sessionStorage['sentinel_intro_completed']`) with Skip Intro, Pause/Resume, Replay Intro, isometric SVG device hub, and smartphone-style `SentinelNotification`.
- **Custom Brand Identity** — Symmetrical circuit-S `SentinelLogo` SVG with `useId()`, animated draw/signal variant, static variant, and simplified `public/favicon.svg`.
- **Persistent Interactive Particle Background** — Canvas-based particle network (`particleNetwork.js`) with tab-hidden pause, reduced-motion fallback, and cursor attraction.
- **Public Website** — Floating glass `Navbar`, Home (`HeroSection`, `AgentRelay`, `IoTNetwork`, `CapabilityCard`, `ArchitectureFlow`, `Footer`), interactive **About** page (`AboutHero`, `ProblemCard`, `ArchitecturePipeline` with Run Simulation, `SecurityComparison`, `TechnologyCard`), and independent **Public Devices** demo page (`/devices`).
- **Demo Authentication** (`/login`) — IndexedDB-backed demo profile creation, sign-in (`demo@sentinel.test` / `Sentinel08`), duplicate email validation, Remember Me (`localStorage` vs `sessionStorage`), Explore Demo, and logout.
- **Authenticated Command Centre** (`/dashboard`, code-split via `React.lazy`):
  - **Sidebar (5 sections):** `Overview`, `My Devices`, `Alerts`, `Analytics`, `Settings`, plus profile chip, Return to Website, and Logout.
  - **Overview:** 4 summary cards (*Total Devices*, *Working Normally*, *Offline Devices*, *Needs Attention*), prominent unresolved *Important Alerts* (highest priority first), concentric **Radial SVG Device Map** (dynamic rings, no React Flow), and *Recent Activity*.
  - **My Devices:** Full CRUD (`+ Add Device`, edit, confirm remove), search/filter/sort, Grid/List toggle, status/health/risk/isolation separation, viewport-fixed portaled `DeviceDetails` drawer with everyday controls and optional collapsed **Demo Controls** (gated by Settings).
  - **Alerts:** Plain-English priority labels (`Immediate action required`, `High priority`, `Needs attention`, `Information`), `Needs Review / All / Resolved` tabs, search, expandable *More Details*, `IncidentDetailsDrawer` with Expected vs Observed comparison, inline isolation confirmation, timeline, and notification bell dropdown.
  - **Analytics (Restored Milestone 13):** All 6 visualizations (Recharts `AreaChart`, Donut `PieChart`, separated Device Health & Status `BarChart`s, Most Affected Devices horizontal `BarChart`, rule-based Simulated Risk Trend `LineChart`, Day × Hour `ActivityHeatmap`), global/custom date filters, duplicate-safe 30-day Sample History loader, paginated `ActivityHistoryTable`, portaled `EventDetailsDrawer`, CSV export, and printable PDF report (`@media print`).
  - **Profile & Settings:** Editable display name, avatar color swatches, read-only email, created date, **Light Mode / Dark Mode** (synchronized with animated topbar sun/moon toggle), English interface locked (Hindi files preserved dormant), notification popup/sound/high-priority toggles + sample preview, text size (`Normal / Large / Extra-Large`), Reduce Motion toggle, **Show Demo Controls** toggle (default `false`), Logout, and **Restore Default Preferences** confirmation modal.

---

## 3. Testing Checklist & Results

### Automated Tests Executed (`frontend/tests/sentinel.test.mjs`)

| Suite | Test | Status |
| --- | --- | --- |
| Priority & Alert Logic | Plain-English user-facing labels preserve internal keys | **PASS** |
| Priority & Alert Logic | Sorts unresolved highest-priority alerts first, resolved last | **PASS** |
| Priority & Alert Logic | Generates monotonic unique incident codes (`INC-1005`, `INC-1001`) | **PASS** |
| Priority & Alert Logic | Normalizes legacy alerts safely with timeline & defaults | **PASS** |
| Device Templates & Artwork | Supports all 5 device types with independent templates | **PASS** |
| Device Templates & Artwork | Maps custom registered devices to matching artwork IDs | **PASS** |
| Analytics Aggregation | Returns `null` percent delta when prior baseline is zero | **PASS** |
| Analytics Aggregation | Tracks health, operational state, and isolation without double-counting | **PASS** |
| Analytics Aggregation | Builds deterministic 30-day sample history with zero duplicate IDs | **PASS** |
| Analytics Aggregation | Handles empty datasets cleanly across all 5 chart builders | **PASS** |
| Analytics Aggregation | Aggregates exact event counts & caps simulated risk score at `100` | **PASS** |
| Radial Spacing Check | 0, 1, 5, 10, 20 devices placed with no colliding coordinates (`dist > 80`) | **PASS** |

### Static & Regression Audits Executed

| Check | Status | Notes |
| --- | --- | --- |
| Missing files / broken imports | **PASS** | `vite build` transformed all 700 modules with 0 unresolved imports |
| Unused Simulation Lab removed | **PASS** | 0 references to `SimulationLab`, `GuidedDemo`, `useSimulationEngine`, `simulationScenarios` |
| React Flow removed | **PASS** | `@xyflow/react` uninstalled from `package.json`; 0 imports in `src/` |
| Language switcher removed | **PASS** | 0 references to `dash-lang` or Hindi UI; `en.js` & `hi.js` preserved dormant |
| System Default UI removed | **PASS** | No active UI exposes `System Default`; unused dictionary key remains inside dormant `en.js`/`hi.js` |
| Timer / listener / rAF cleanup | **PASS** | 0 source files with `addEventListener`, `setInterval`, or `requestAnimationFrame` lacking matching cleanup |
| `oxlint` static analysis | **PASS** | 0 errors, 14 non-blocking warnings |
| Production build | **PASS** | Exit code 0, `484ms` |

### Tests That Could Not Be Executed (Requires Live Browser)

Because Chrome remote debugging (`DevToolsActivePort`) is unavailable in this environment, the following interactive checks **were not executed automatically** and should be run manually before the hackathon demo:

- [ ] End-to-end intro sequence playback, Skip Intro, Pause/Resume, Enter, Replay Intro, and browser Back/Forward history.
- [ ] Live Login / Registration / Remember Me / Logout / direct `/dashboard` redirect / multi-profile switching in IndexedDB.
- [ ] Interactive Device Management UI flows (rapid double-clicks, deleting during transition, deleting all devices, modal focus trap).
- [ ] Visual inspection of the radial SVG network at 0, 1, 5, 10, and 20 devices (checking label overlap across fonts/screen DPI).
- [ ] Full 19-step cross-module walkthrough in a live browser.
- [ ] Real visual checks at `320px`, `375px`, `425px`, `768px`, `1024px`, `1366px`, `1440px`, and `1920px` in both **Light Mode** and **Dark Mode**.
- [ ] CSV file download confirmation & browser **Print / Save as PDF** visual layout.
- [ ] DevTools Console runtime error checks & Lighthouse performance/accessibility scores.

---

## 4. Bugs Discovered & Fixed

| Bug | File | Fix |
| --- | --- | --- |
| Freshly registered profiles lacked `createdAt` in React state until refresh | `src/pages/LoginPage.jsx`, `src/data/demoProfiles.js` | Added `createdAt: Date.now()` on profile creation and accepted it in `registerProfile` |
| Unsafely reading `problem.name` on thrown storage errors | `src/pages/LoginPage.jsx` | Switched to optional chaining `problem?.name === 'ConstraintError'` |
| Missing Dark Mode overrides on modals, device `⋮` menus, filters, and incident drawers (Milestone 16) | `src/styles/themes.css` | Added exact selectors for `.dash-modal`, `.dev-card__menu`, `.dev-select`, `.dev-view-toggle`, `.inc-*` |
| `useStore` helper name triggered 9 `rules-of-hooks` lint errors (Milestone 16) | `src/data/demoProfiles.js` | Renamed `useStore` → `withStore` |
| Missing `recordAnalytics` dependency in `removeDevice` callback (Milestone 16) | `src/hooks/useDeviceSimulation.js` | Added `recordAnalytics` to `useCallback` deps |
| `DeviceFormModal` lacked `aria-invalid` field highlighting & double-submit guard (Milestone 16) | `src/components/dashboard/DeviceFormModal.jsx` | Added `invalidField`, `aria-invalid`, and `submitting` state |

---

## 5. Remaining Known Issues

1. **14 non-blocking `oxlint` warnings:** Primarily `react(set-state-in-effect)` advisories inside animated drawer close timers (`DeviceDetails.jsx`, `IncidentDetailsDrawer.jsx`), form sync effects (`ProfileSettings.jsx`), pagination clamping (`ActivityHistoryTable.jsx`), async IndexedDB hydration (`PreferencesContext.jsx`, `useDeviceSimulation.js`), and `only-export-components` in `PreferencesContext.jsx`. None break runtime behavior.
2. **Dashboard chunk size advisory:** `DashboardPage.js` is `569.54 kB` (due to Recharts); public initial JS is already split cleanly under `500 kB`.
3. **Dormant dictionary keys:** `src/translations/en.js` and `src/translations/hi.js` still contain `settings.themeSystem` for future restoration, though neither string is rendered anywhere in the active UI.
4. **Live browser / Lighthouse measurements unavailable:** See Section 3 above.

---

## 6. Production Build & Bundle Results

```text
vite v8.4.4 building client environment for production...
✓ 700 modules transformed.
dist/index.html                           0.76 kB │ gzip:   0.41 kB
dist/assets/index-B7z0seHw.css          100.02 kB │ gzip:  17.89 kB
dist/assets/DashboardPage-D57ykIuP.css   76.46 kB │ gzip:  13.38 kB
dist/assets/index-BurxzAB4.js           471.86 kB │ gzip: 137.56 kB
dist/assets/DashboardPage-DtZv5e44.js   569.54 kB │ gzip: 153.89 kB
✓ built in 484ms
```

**Optimization achieved via route code-splitting (`React.lazy`):** Public visitors download **`471.86 kB`** JS (`137.56 kB` gzip) and **`100.02 kB`** CSS (`17.89 kB` gzip), while Recharts and the dashboard load only after login.

---

## 7. Technology Stack & Key Dependencies

- **React:** `^19.3.1` (`react`, `react-dom`)
- **Routing:** `react-router-dom` `^7.18.8`
- **Charts:** `recharts` `^3.11.3`
- **Build & Dev:** `vite` `^8.4.3`, `@vitejs/plugin-react` `^6.3.1`
- **Linting:** `oxlint` `^1.97.0`
- **Unit Testing:** Node.js built-in test runner (`node --test`, tested on Node `v26.15.0`)
- **Storage:** Browser IndexedDB (`sentinel-demo`, schema v4), `sessionStorage`, `localStorage`
- **Fonts:** Google Fonts (`Space Grotesk`, `Inter`)

*(Previously used `@xyflow/react` was removed cleanly in Milestone 14.1.)*

---

## 8. Existing Folder Structure (`frontend/`)

```text
frontend/
  index.html
  package.json
  public/favicon.svg
  tests/sentinel.test.mjs
  src/
    App.jsx, main.jsx
    animations/       particleNetwork.js, sentinelLogo.css
    components/
      about/          AboutHero, ArchitecturePipeline, ProblemCard, SecurityComparison, TechnologyCard
      analytics/      ActivityHeatmap, ActivityHistoryTable, AnalyticsCharts, AnalyticsView, EventDetailsDrawer
      dashboard/      ConfirmRemoveModal, DashboardIcons, DashboardOverview, DashboardSidebar,
                      DashboardTopbar, DashboardTopology, DeviceFormModal, DeviceManagementView,
                      IncidentDetailsDrawer, RecentAlertsPanel, SecurityAlertsView
      devices/        DeviceActivityChart, DeviceCard, DeviceControls, DeviceDetails,
                      DeviceFilters, DeviceGrid, DeviceOverview, DeviceStatusBadge
      settings/       AccessibilitySettings, AppearanceSettings, NotificationSettings,
                      ProfileSettings, SettingsPage
      (shared)        AgentRelay, ArchitectureFlow, CapabilityCard, DeviceInfoPanel, Footer,
                      HeroSection, InteractiveBackground, IntroControls, IoTDevice, IoTNetwork,
                      Navbar, NetworkConnection, SentinelHub, SentinelLogo, SentinelNotification
    context/          PreferencesContext.jsx
    data/             aboutContent, analyticsHelpers, dashboardData, demoProfiles,
                      landingContent, simulatedDevices
    hooks/            useDeviceSimulation.js, useScrollReveal.js
    pages/            AboutPage, DashboardPage, DevicesPage, HomePage, IntroPage, LoginPage, WelcomePage
    styles/           about, alerts, analytics, dashboard, devices, global, homePage,
                      interactiveBackground, intro, login, settings, simplified, site, themes
    translations/     en.js (active), hi.js (preserved dormant)
```

---

## 9. IndexedDB Database Structure (`sentinel-demo`, Schema v4)

| Object Store | Key Path | Purpose |
| --- | --- | --- |
| `profiles` | `email` | Demo user profiles (`name`, `email`, `createdAt`). Seeded with `demo@sentinel.test`. |
| `workspaces` | `email` | Per-profile `devices`, `eventLog`, `alerts`, `analyticsEvents` (capped at 1,200), `updatedAt`. |
| `simulationHistory` | `email` | Retained from v3 so existing browser DBs never fail version downgrade. |
| `preferences` | `email` | Per-profile `theme` (`light`/`dark`), `language` (`en`), `avatarColor`, `textSize`, `reduceMotion`, notification toggles, `showDemoControls`. |

---

## 10. Frontend Simulation Limitations & Future Backend Integration Points

**Current limitations (100% frontend-only):**
- No real IoT devices, MQTT/WebSocket telemetry, network scanning, or physical isolation.
- Authentication uses a shared public demo code (`Sentinel08`) stored in browser storage — **not** secure production auth.
- Risk scores (`Low=10, Medium=25, High=50, Critical=80`, capped at 100) and anomalies are **deterministic rule-based simulations**, not trained ML models.
- All data lives locally in the visitor's browser IndexedDB (clearing site data wipes it; no cross-device sync).

**Components using mock/local data & future backend integration points:**

| Area | Current File(s) | Future Backend Replacement |
| --- | --- | --- |
| Auth & Profiles | `data/demoProfiles.js`, `pages/LoginPage.jsx` | Real Auth API (JWT/session cookies, password hashing, RBAC, email verification) |
| Device Registry & Control | `hooks/useDeviceSimulation.js`, `data/simulatedDevices.js` | REST CRUD API + MQTT/WebSocket broker command & heartbeat stream |
| Alerts & Anomaly Engine | `data/dashboardData.js`, `hooks/useDeviceSimulation.js` | Backend rule/ML inference pipeline persisting incidents in SQL/TimescaleDB |
| Analytics & History | `data/analyticsHelpers.js`, `components/analytics/*` | Server-side time-series aggregation endpoints (paginated history, CSV/PDF jobs) |
| Preferences | `context/PreferencesContext.jsx` | User settings endpoint synced across browsers/devices |
| Public Demo Showcase | `pages/DevicesPage.jsx`, `components/IoTNetwork.jsx` | Can remain static mock sandbox for marketing visitors |
