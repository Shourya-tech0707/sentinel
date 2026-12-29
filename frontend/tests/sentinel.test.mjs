import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { performLogout } from '../src/services/authService.js'
import { executeConfirmRemove } from '../src/services/deviceService.js'
import {
  buildActivityHeatmap,
  buildActivitySeries,
  buildDeviceHealthBreakdown,
  buildMostAffectedDevices,
  buildRiskTrendSeries,
  buildThreatDistribution,
  computePercentDelta,
  createSampleHistoryRecords,
  filterAnalyticsEvents,
  filterAnalyticsIncidents,
  normalizeAnalyticsEvent,
  resolveTimeWindow,
} from '../src/data/analyticsHelpers.js'
import {
  createInitialAlerts,
  getNextIncidentCode,
  INCIDENT_RISK_META,
  normalizeIncident,
  sortAlertsByPriority,
} from '../src/data/dashboardData.js'
import {
  getDeviceArtworkId,
  getDeviceTypeTemplate,
  INITIAL_DEVICE_STATES,
  REGISTERED_DEVICE_TYPES,
} from '../src/data/simulatedDevices.js'

describe('Priority & Alert Logic', () => {
  it('uses plain-English user-facing labels while preserving internal keys', () => {
    assert.equal(INCIDENT_RISK_META.Critical.label, 'Immediate action required')
    assert.equal(INCIDENT_RISK_META.High.label, 'High priority')
    assert.equal(INCIDENT_RISK_META.Medium.label, 'Needs attention')
    assert.equal(INCIDENT_RISK_META.Low.label, 'Information')
  })

  it('sorts unresolved highest-priority alerts first, resolved last', () => {
    const sample = [
      { id: '1', risk: 'Critical', status: 'Resolved', timestampMs: 300 },
      { id: '2', risk: 'Low', status: 'Open', timestampMs: 200 },
      { id: '3', risk: 'Critical', status: 'Open', timestampMs: 100 },
      { id: '4', risk: 'High', status: 'Acknowledged', timestampMs: 400 },
    ]
    const sorted = sortAlertsByPriority(sample)
    assert.deepEqual(sorted.map((a) => a.id), ['3', '4', '2', '1'])
  })

  it('generates monotonic unique incident codes', () => {
    const seeded = createInitialAlerts()
    assert.equal(getNextIncidentCode(seeded), 'INC-1005')
    assert.equal(getNextIncidentCode([]), 'INC-1001')
  })

  it('normalizes legacy alerts safely with timeline and defaults', () => {
    const norm = normalizeIncident({ id: 'old-1', title: 'Test', risk: 'Invalid' }, 1099)
    assert.equal(norm.incidentId, 'INC-1099')
    assert.equal(norm.risk, 'Medium')
    assert.equal(norm.status, 'Open')
    assert.ok(Array.isArray(norm.timeline) && norm.timeline.length === 1)
  })
})

describe('Device Templates & Artwork', () => {
  it('supports all 5 required device types with independent templates', () => {
    assert.equal(REGISTERED_DEVICE_TYPES.length, 5)
    for (const type of REGISTERED_DEVICE_TYPES) {
      const tpl = getDeviceTypeTemplate(type.value)
      assert.equal(tpl.value, type.value)
      assert.ok(tpl.normalReadings.length > 0)
      assert.ok(tpl.offlineReadings.length > 0)
      assert.ok(tpl.abnormalReadings.length > 0)
    }
  })

  it('maps newly registered custom devices to matching artwork IDs', () => {
    const cam = { id: 'dev-custom-99', deviceType: 'Smart Camera' }
    assert.equal(getDeviceArtworkId(cam), 'smart-camera')
    assert.equal(getDeviceArtworkId(INITIAL_DEVICE_STATES[0]), 'smart-camera')
  })
})

describe('Analytics Aggregation & Integrity', () => {
  it('never returns misleading percent deltas when baseline is zero', () => {
    assert.equal(computePercentDelta(10, 0), null)
    assert.equal(computePercentDelta(0, 0), null)
    assert.equal(computePercentDelta(15, 10), 50)
    assert.equal(computePercentDelta(5, 10), -50)
  })

  it('tracks device health, operational state, and isolation without double-counting', () => {
    const mockDevices = [
      { id: 'd1', operationalStatus: 'online', health: 'healthy', isolated: false },
      { id: 'd2', operationalStatus: 'online', health: 'warning', isolated: true },
      { id: 'd3', operationalStatus: 'offline', health: 'healthy', isolated: false },
      { id: 'd4', operationalStatus: 'starting', health: 'fault', isolated: false },
    ]
    const breakdown = buildDeviceHealthBreakdown(mockDevices)
    const healthSum = breakdown.healthChart.reduce((s, x) => s + x.value, 0)
    const opSum = breakdown.operationalChart.reduce((s, x) => s + x.value, 0)
    assert.equal(healthSum, mockDevices.length)
    assert.equal(opSum, mockDevices.length)
    assert.equal(breakdown.isolation.isolated, 1)
    assert.equal(breakdown.isolation.connected, 3)
  })

  it('builds deterministic sample history with zero duplicate IDs', () => {
    const a = createSampleHistoryRecords(INITIAL_DEVICE_STATES)
    const b = createSampleHistoryRecords(INITIAL_DEVICE_STATES)
    const idsA = new Set(a.sampleEvents.map((e) => e.id))
    assert.equal(idsA.size, a.sampleEvents.length)
    assert.deepEqual(a.sampleEvents.map((e) => e.id), b.sampleEvents.map((e) => e.id))
    assert.ok(a.sampleEvents.every((e) => e.isSample === true))
    assert.ok(a.sampleIncidents.every((i) => i.isSample === true))
  })

  it('handles empty datasets cleanly across all chart builders', () => {
    const win = resolveTimeWindow('24h')
    assert.equal(buildActivitySeries([], win, '24h').reduce((s, b) => s + b.total, 0), 0)
    assert.equal(buildRiskTrendSeries([], win, '24h').every((b) => b.score === 0), true)
    assert.equal(buildThreatDistribution([]).reduce((s, d) => s + d.value, 0), 0)
    assert.equal(buildMostAffectedDevices([]).length, 0)
    assert.equal(buildActivityHeatmap([]).hasAnyData, false)
  })

  it('aggregates event counts accurately and caps simulated risk score at 100', () => {
    const now = Date.now()
    const win = resolveTimeWindow('24h', '', '', now)
    const rawEvents = [
      { id: 'e1', timestampMs: now - 1000, kind: 'normal', deviceId: 'smart-camera', label: 'Heartbeat' },
      { id: 'e2', timestampMs: now - 2000, kind: 'suspicious', deviceId: 'temperature-sensor', label: 'Spike', risk: 'High' },
    ].map((e) => normalizeAnalyticsEvent(e))

    const filtered = filterAnalyticsEvents(rawEvents, { deviceId: 'all', deviceType: 'all', location: 'all', risk: 'all', category: 'all' }, win)
    assert.equal(filtered.length, 2)

    const series = buildActivitySeries(filtered, win, '24h')
    assert.equal(series.reduce((s, b) => s + b.normal, 0), 1)
    assert.equal(series.reduce((s, b) => s + b.suspicious, 0), 1)

    const heavyIncidents = [
      { id: 'i1', deviceId: 'd1', deviceName: 'Cam', deviceCode: 'C1', risk: 'Critical', timestampMs: now - 5000 },
      { id: 'i2', deviceId: 'd1', deviceName: 'Cam', deviceCode: 'C1', risk: 'High', timestampMs: now - 6000 },
    ]
    const riskSeries = buildRiskTrendSeries(heavyIncidents, win, '24h')
    assert.ok(riskSeries.every((b) => b.score <= 100))
    assert.equal(Math.max(...riskSeries.map((b) => b.score)), 100)

    const ranked = buildMostAffectedDevices(heavyIncidents)
    assert.equal(ranked[0].count, 2)
    assert.equal(ranked[0].highestRisk, 'Critical')

    const hm = buildActivityHeatmap(filtered)
    assert.equal(hm.hasAnyData, true)
    const totalHm = hm.rows.reduce((s, r) => s + r.cells.reduce((cs, c) => cs + c.total, 0), 0)
    assert.equal(totalHm, 2)

    const filteredInc = filterAnalyticsIncidents(
      heavyIncidents,
      { deviceId: 'all', deviceType: 'all', location: 'all', risk: 'Critical' },
      win,
      {},
    )
    assert.equal(filteredInc.length, 1)
  })
})

describe('Radial Concentric Ring Spacing Check (0, 1, 5, 10, 20 devices)', () => {
  function computeNodes(count) {
    const rings = []
    let idx = 0
    let rIdx = 0
    while (idx < count) {
      const cap = rIdx === 0 ? 8 : 12
      rings.push({ rIdx, n: Math.min(cap, count - idx) })
      idx += cap
      rIdx += 1
    }
    const vbHeight = Math.max(1, rings.length) === 1 ? 540 : 540 + (rings.length - 1) * 230
    const cx = 500
    const cy = vbHeight / 2
    const pts = []
    rings.forEach(({ rIdx: ring, n }) => {
      const rx = ring === 0 ? (n <= 5 ? 320 : 355) : 355 + ring * 115
      const ry = ring === 0 ? (n <= 5 ? 190 : 205) : 205 + ring * 125
      const startAngle = ring === 0 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / n
      for (let i = 0; i < n; i += 1) {
        const a = startAngle + (Math.PI * 2 * i) / Math.max(1, n)
        pts.push({ x: Math.round(cx + Math.cos(a) * rx), y: Math.round(cy + Math.sin(a) * ry) })
      }
    })
    return pts
  }

  for (const count of [0, 1, 5, 10, 20]) {
    it(`places ${count} device(s) cleanly with no identical/colliding coordinates`, () => {
      const pts = computeNodes(count)
      assert.equal(pts.length, count)
      for (let i = 0; i < pts.length; i += 1) {
        for (let j = i + 1; j < pts.length; j += 1) {
          const dist = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)
          assert.ok(dist > 80, `Nodes ${i} and ${j} too close (${dist.toFixed(1)}px) for ${count} devices`)
        }
      }
    })
  }
})

describe('Backend Integration Honest Telemetry Mapping', () => {
  it('never counts unknown-health backend devices as healthy', () => {
    const backendDevices = [
      { id: 'DEV-001', operationalStatus: 'offline', health: 'unknown', isolated: false },
      { id: 'DEV-002', operationalStatus: 'offline', health: 'unknown', isolated: false },
    ]
    const breakdown = buildDeviceHealthBreakdown(backendDevices)
    const healthy = breakdown.healthChart.find((x) => x.name === 'Healthy')?.value || 0
    const awaiting = breakdown.healthChart.find((x) => x.name === 'Awaiting data')?.value || 0
    assert.equal(healthy, 0)
    assert.equal(awaiting, 2)
    assert.equal(breakdown.operationalChart.find((x) => x.name === 'Offline')?.value, 2)
  })
})

describe('Milestone 5.1 Integration Corrections (Regression)', () => {
  it('handles backend logout success cleanly', async () => {
    let calls = 0
    const ref = { current: false }
    const result = await performLogout({
      authMode: 'backend',
      logoutFn: async () => {
        calls += 1
      },
      inFlightRef: ref,
    })
    assert.equal(calls, 1)
    assert.deepEqual(result, { ok: true, expired: false })
    assert.equal(ref.current, false)
  })

  it('treats already-expired session (HTTP 401) as safely logged out', async () => {
    const ref = { current: false }
    const result = await performLogout({
      authMode: 'backend',
      logoutFn: async () => {
        const err = new Error('Expired')
        err.status = 401
        throw err
      },
      inFlightRef: ref,
    })
    assert.deepEqual(result, { ok: true, expired: true })
    assert.equal(ref.current, false)
  })

  it('never reports successful logout on network or 503 failure', async () => {
    const ref = { current: false }
    const netResult = await performLogout({
      authMode: 'backend',
      logoutFn: async () => {
        const err = new Error('Unable to connect to SENTINEL services.')
        err.status = 0
        err.isNetwork = true
        throw err
      },
      inFlightRef: ref,
    })
    assert.equal(netResult.ok, false)
    assert.match(netResult.error, /Unable to connect/i)
    assert.equal(ref.current, false)

    const srvResult = await performLogout({
      authMode: 'backend',
      logoutFn: async () => {
        const err = new Error('Service unavailable')
        err.status = 503
        throw err
      },
      inFlightRef: ref,
    })
    assert.equal(srvResult.ok, false)
    assert.equal(ref.current, false)
  })

  it('prevents duplicate logout requests while one is pending', async () => {
    let calls = 0
    let release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    const ref = { current: false }
    const first = performLogout({
      authMode: 'backend',
      logoutFn: async () => {
        calls += 1
        await gate
      },
      inFlightRef: ref,
    })
    const second = await performLogout({
      authMode: 'backend',
      logoutFn: async () => {
        calls += 1
      },
      inFlightRef: ref,
    })
    assert.equal(second.skipped, true)
    assert.equal(calls, 1)
    release()
    assert.equal((await first).ok, true)
  })

  it('preserves demo logout without invoking backend logout', async () => {
    let backendCalls = 0
    let demoCleared = false
    const result = await performLogout({
      authMode: 'demo',
      logoutFn: async () => {
        backendCalls += 1
      },
      clearDemoSession: () => {
        demoCleared = true
      },
      inFlightRef: { current: false },
    })
    assert.equal(result.ok, true)
    assert.equal(backendCalls, 0)
    assert.equal(demoCleared, true)
  })

  it('awaits deletion, prevents duplicates, and surfaces backend delete errors', async () => {
    let calls = 0
    let release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    const ref = { current: false }
    const first = executeConfirmRemove({
      deviceId: 'DEV-001',
      onConfirm: async () => {
        calls += 1
        await gate
        return { ok: true }
      },
      inFlightRef: ref,
    })
    const duplicate = await executeConfirmRemove({
      deviceId: 'DEV-001',
      onConfirm: async () => {
        calls += 1
        return { ok: true }
      },
      inFlightRef: ref,
    })
    assert.equal(duplicate.skipped, true)
    assert.equal(calls, 1)
    release()
    assert.equal((await first).ok, true)

    const failed = await executeConfirmRemove({
      deviceId: 'DEV-002',
      onConfirm: async () => ({ ok: false, error: 'Database locked' }),
      inFlightRef: ref,
    })
    assert.equal(failed.ok, false)
    assert.equal(failed.error, 'Database locked')
    assert.equal(ref.current, false)
  })

  it('verifies registered-mode guards & honest empty states in source modules', () => {
    const appSrc = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
    const dashSrc = readFileSync(new URL('../src/pages/DashboardPage.jsx', import.meta.url), 'utf8')
    const simSrc = readFileSync(new URL('../src/hooks/useDeviceSimulation.js', import.meta.url), 'utf8')
    const alertsSrc = readFileSync(new URL('../src/components/dashboard/SecurityAlertsView.jsx', import.meta.url), 'utf8')
    const mgmtSrc = readFileSync(new URL('../src/components/dashboard/DeviceManagementView.jsx', import.meta.url), 'utf8')
    const chartsSrc = readFileSync(new URL('../src/components/analytics/AnalyticsCharts.jsx', import.meta.url), 'utf8')
    const heatmapSrc = readFileSync(new URL('../src/components/analytics/ActivityHeatmap.jsx', import.meta.url), 'utf8')

    assert.equal(appSrc.includes('logoutAccount().catch(() => {})'), false)
    assert.ok(appSrc.includes('performLogout'))
    assert.ok(dashSrc.includes('enabled: !isBackendMode'))
    assert.ok(simSrc.includes('if (!enabled) return undefined'))
    assert.ok(alertsSrc.includes('No security alerts matching this view.'))
    assert.ok(alertsSrc.includes('Monitoring data is not available yet.'))
    assert.ok(mgmtSrc.includes("'Device Registry'"))
    assert.ok(chartsSrc.includes('Alert Frequency Over Time'))
    assert.ok(chartsSrc.includes('Waiting for device activity'))
    assert.ok(heatmapSrc.includes('Analytics will appear once monitoring begins.'))
  })
})