import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  deriveMonitoringState,
  formatDeviceReadings,
  formatDetectionMeta,
} from '../src/services/telemetryService.js'
import { mapBackendAlertToUi } from '../src/services/alertService.js'
import { mapBackendDeviceToUi } from '../src/services/deviceService.js'
import {
  buildAnalyticsRequestParams,
  fetchPaginatedAlertSnapshot,
  mergeAlertPages,
  pickNewAlertNotification,
} from '../src/hooks/useBackendMonitoring.js'

const SRC = (rel) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8')

describe('Milestone B11 — Telemetry Formatting & Units', () => {
  it('formats Smart Camera readings with exact units', () => {
    const out = formatDeviceReadings('Smart Camera', {
      data_transfer_kb: 420.55,
      cpu_usage_percent: 38.2,
      temperature_c: 41.0,
      motion_detected: true,
    })
    assert.deepEqual(
      out.map((r) => [r.label, r.value]),
      [
        ['Data Transfer', '420.6 KB'],
        ['CPU Usage', '38.2 %'],
        ['Temperature', '41.0 °C'],
        ['Motion Detection', 'Detected'],
      ],
    )
  })

  it('formats Smart Lock, Temperature Sensor, Energy Meter, and Industrial Sensor readings', () => {
    const lock = formatDeviceReadings('Smart Lock', {
      battery_percent: 88,
      lock_state: 'locked',
      successful_access_count: 5,
      failed_access_count: 2,
    })
    assert.equal(lock.find((r) => r.key === 'lock_state').value, 'Locked')
    assert.equal(lock.find((r) => r.key === 'failed_access_count').value, '2')

    const temp = formatDeviceReadings('Temperature Sensor', {
      temperature_c: 26.4,
      humidity_percent: 58.1,
      battery_percent: 91.5,
    })
    assert.equal(temp[0].value, '26.4 °C')
    assert.equal(temp[1].value, '58.1 %')

    const energy = formatDeviceReadings('Smart Energy Meter', {
      voltage_v: 230.2,
      current_a: 6.45,
      power_w: 1484.8,
      energy_kwh: 12.3456,
    })
    assert.equal(energy[0].value, '230.2 V')
    assert.equal(energy[3].value, '12.3456 kWh')

    const ind = formatDeviceReadings('Industrial Sensor', {
      vibration_mm_s: 3.12,
      temperature_c: 61.5,
      operating_load_percent: 72.4,
    })
    assert.equal(ind[0].value, '3.12 mm/s')
    assert.equal(ind[2].value, '72.4 %')
  })
})

describe('Milestone B11 — AI Anomaly Detection Honesty', () => {
  it('never classifies null or unavailable predictions as normal', () => {
    const missing = formatDetectionMeta(null)
    assert.equal(missing.statusKey, 'unavailable')
    assert.equal(missing.label, 'Analysis unavailable')
    assert.equal(missing.anomalyScore, null)

    const unavail = formatDetectionMeta({
      anomaly_detected: null,
      detection_method: 'unavailable',
      explanation: 'Model missing',
      anomaly_score: null,
      model_version: null,
    })
    assert.equal(unavail.statusKey, 'unavailable')
    assert.equal(unavail.label, 'Analysis unavailable')
    assert.equal(unavail.methodLabel, 'Unavailable')
  })

  it('preserves raw Isolation Forest score without fake confidence percentages', () => {
    const det = formatDetectionMeta({
      anomaly_detected: true,
      ml_anomaly: true,
      rule_anomaly: false,
      detection_method: 'ml+rule',
      explanation: 'Unusual pattern detected.',
      anomaly_score: -0.1842,
      model_version: 'iforest-1.1.0',
      evaluated_at: '2026-12-29T10:00:00Z',
    })
    assert.equal(det.statusKey, 'unusual')
    assert.equal(det.label, 'Unusual')
    assert.equal(det.anomalyScore, -0.1842)
    assert.equal(det.modelVersion, 'iforest-1.1.0')
    assert.equal(det.methodLabel, 'ML + Rules')
  })
})

describe('Milestone B11 — Monitoring Availability States', () => {
  it('distinguishes backend unavailable, MQTT disabled, error, disconnected, waiting, and active', () => {
    assert.equal(deriveMonitoringState({ backendError: true }).key, 'backend_unavailable')
    assert.equal(deriveMonitoringState({ health: { mqtt: 'disabled' } }).key, 'mqtt_disabled')
    assert.equal(deriveMonitoringState({ health: { mqtt: 'error' } }).key, 'mqtt_error')
    assert.equal(deriveMonitoringState({ health: { mqtt: 'connecting' } }).key, 'mqtt_connecting')
    assert.equal(deriveMonitoringState({ health: { mqtt: 'disconnected' } }).key, 'mqtt_disconnected')
    assert.equal(
      deriveMonitoringState({
        health: { mqtt: 'connected' },
        telemetrySummary: { total_telemetry_records: 0 },
      }).key,
      'waiting_telemetry',
    )
    const active = deriveMonitoringState({
      health: { mqtt: 'connected' },
      telemetrySummary: { total_telemetry_records: 12 },
    })
    assert.equal(active.key, 'monitoring_active')
    assert.equal(active.isHealthy, true)
  })
})

describe('Milestone B11 — Alerts, Notifications & Device Mapping', () => {
  it('maps backend alert payloads verbatim without inventing risk scores', () => {
    const mapped = mapBackendAlertToUi({
      alert_id: 'ALT-0042',
      device_id: 'DEV-003',
      device_name: 'Barn Sensor',
      device_type: 'Temperature Sensor',
      risk_level: 'high',
      reason: 'Strong temperature spike',
      recommended_action: 'Check ventilation.',
      detection_method: 'ml+rule',
      status: 'acknowledged',
      occurrence_count: 3,
      timestamp: '2026-12-29T10:00:00Z',
      last_seen_at: '2026-12-29T10:05:00Z',
      acknowledged_at: '2026-12-29T10:06:00Z',
      resolved_at: null,
    })
    assert.equal(mapped.id, 'ALT-0042')
    assert.equal(mapped.riskLevel, 'high')
    assert.equal(mapped.status, 'Acknowledged')
    assert.equal(mapped.occurrenceCount, 3)
    assert.equal(mapped.isUnread, false)
    assert.equal(mapped.isBackendAlert, true)
  })

  it('never fires notification toasts on initial load or repeats the same alert', () => {
    const seen = new Map()
    const a1 = { id: 'ALT-1', statusKey: 'active', riskLevel: 'high' }
    const a2 = { id: 'ALT-2', statusKey: 'active', riskLevel: 'medium' }

    // Initial load records IDs + state silently
    assert.equal(pickNewAlertNotification([a1], seen, true), null)
    // Polling same alert again does NOT notify
    assert.equal(pickNewAlertNotification([a1], seen, false), null)
    // Brand new active alert fires ONCE
    assert.equal(pickNewAlertNotification([a1, a2], seen, false)?.id, 'ALT-2')
    assert.equal(pickNewAlertNotification([a1, a2], seen, false), null)
  })

  it('B11.1: notifies when an acknowledged medium alert escalates to active high risk', () => {
    const seen = new Map()
    const medActive = { id: 'ALT-10', statusKey: 'active', riskLevel: 'medium' }
    const medAck = { id: 'ALT-10', statusKey: 'acknowledged', riskLevel: 'medium' }
    const highActive = { id: 'ALT-10', statusKey: 'active', riskLevel: 'high' }
    const highResolved = { id: 'ALT-10', statusKey: 'resolved', riskLevel: 'high' }

    // Initial load records baseline
    assert.equal(pickNewAlertNotification([medActive], seen, true), null)
    // Acknowledgement does NOT notify
    assert.equal(pickNewAlertNotification([medAck], seen, false), null)
    // Escalation from acknowledged medium -> active high MUST notify once
    const escalated = pickNewAlertNotification([highActive], seen, false)
    assert.equal(escalated?.id, 'ALT-10')
    assert.equal(escalated?._isEscalation, true)
    // Subsequent identical poll stays silent
    assert.equal(pickNewAlertNotification([highActive], seen, false), null)
    // Resolution stays silent; reopening as active high notifies once
    assert.equal(pickNewAlertNotification([highResolved], seen, false), null)
    assert.equal(pickNewAlertNotification([highActive], seen, false)?.id, 'ALT-10')
  })

  it('B11.1: advances rolling analytics windows while keeping custom ranges fixed', () => {
    const t0 = Date.parse('2026-12-29T10:00:00.000Z')
    const t1 = Date.parse('2026-12-29T10:05:00.000Z')

    const rollingSpec = {
      range: '1h',
      deviceId: 'DEV-003',
      deviceType: 'Temperature Sensor',
      location: 'Lab',
      riskLevel: 'high',
    }
    const r0 = buildAnalyticsRequestParams(rollingSpec, t0)
    const r1 = buildAnalyticsRequestParams(rollingSpec, t1)
    assert.equal(r0.deviceId, 'DEV-003')
    assert.equal(r0.riskLevel, 'high')
    assert.equal(r1.deviceId, 'DEV-003')
    assert.equal(r1.endTime, '2026-12-29T10:05:00.000Z')
    assert.ok(Date.parse(r1.endTime) > Date.parse(r0.endTime))

    const customSpec = {
      range: 'custom',
      customStart: '2026-12-01',
      customEnd: '2026-12-10',
      deviceId: 'all',
    }
    const c0 = buildAnalyticsRequestParams(customSpec, t0)
    const c1 = buildAnalyticsRequestParams(customSpec, t1)
    assert.equal(c0.startTime, c1.startTime)
    assert.equal(c0.endTime, c1.endTime)
  })

  it('B11.1: merges paginated alerts without duplicates and avoids stale interval closures', () => {
    const merged = mergeAlertPages(
      [{ id: 'ALT-3' }, { id: 'ALT-2' }],
      [{ id: 'ALT-2' }, { id: 'ALT-1' }],
    )
    assert.deepEqual(
      merged.map((x) => x.id),
      ['ALT-3', 'ALT-2', 'ALT-1'],
    )

    const hookSrc = SRC('hooks/useBackendMonitoring.js')
    assert.match(hookSrc, /analyticsParamsRef\.current/)
    assert.match(hookSrc, /fetchAnalyticsRef\.current/)
    assert.match(hookSrc, /loadMoreAlerts/)
    assert.match(hookSrc, /updateAlertFilters/)
    assert.doesNotMatch(hookSrc, /eslint-disable-line react-hooks\/exhaustive-deps/)
  })

  it('uses honest waiting message for newly registered devices with no telemetry', () => {
    const dev = mapBackendDeviceToUi({
      device_id: 'DEV-009',
      name: 'New Lock',
      device_type: 'Smart Lock',
      location: 'Side Gate',
      status: 'offline',
      health: 'unknown',
      risk_level: 'unknown',
      reporting_interval: 15,
      created_at: '2026-12-29T10:00:00Z',
      updated_at: '2026-12-29T10:00:00Z',
      last_seen: null,
    })
    assert.match(dev.description, /Waiting for first device reading/i)
    assert.equal(dev.health, 'unknown')
    assert.equal(dev.securityRisk, 'unknown')
  })

  it('B12: refreshes >200 loaded alerts across multiple pages without truncation', async () => {
    const all260 = Array.from({ length: 260 }, (_, idx) => ({
      id: `ALT-${String(idx + 1).padStart(4, '0')}`,
    }))
    const calls = []
    const snap = await fetchPaginatedAlertSnapshot({
      targetCount: 260,
      pageSize: 200,
      fetchPage: async ({ limit, offset }) => {
        calls.push({ limit, offset })
        return {
          total: all260.length,
          items: all260.slice(offset, offset + limit),
        }
      },
    })
    assert.deepEqual(calls, [
      { limit: 200, offset: 0 },
      { limit: 60, offset: 200 },
    ])
    assert.equal(snap.total, 260)
    assert.equal(snap.items.length, 260)
    assert.equal(snap.items[259].id, 'ALT-0260')
  })

  it('B12: keeps SecurityAlertsView filters controlled by hook state across navigation', () => {
    const alertsViewSrc = SRC('components/dashboard/SecurityAlertsView.jsx')
    assert.match(alertsViewSrc, /mapApiStatusToTab\(alertFilters\.status\)/)
    assert.match(alertsViewSrc, /alertFilters\.riskLevel/)
    assert.match(alertsViewSrc, /alertFilters\.deviceId/)
  })

  it('confirms DashboardPage wired backend monitoring and preserved demo mode', () => {
    const dash = SRC('pages/DashboardPage.jsx')
    assert.match(dash, /useBackendMonitoring/)
    assert.match(dash, /const alerts = isBackendMode \? monitoring\.alerts : demo\.alerts/)
    assert.match(dash, /const eventLog = isBackendMode \? backendEventLog : demo\.eventLog/)
    assert.match(dash, /monitoring\.acknowledgeAlert/)
    assert.match(dash, /monitoring\.resolveAlert/)
    assert.doesNotMatch(dash, /alerts = isBackendMode \? EMPTY_LIST/)
  })
})
