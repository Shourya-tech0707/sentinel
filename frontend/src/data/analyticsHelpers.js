/*
  Pure data aggregation, filtering, risk calculation, sample-history generation,
  and CSV export helpers for Milestone 13 — Advanced Analytics & Activity History.

  All metrics and risk indicators are strictly rule-based frontend simulations
  computed directly from timestamped event and incident records (no random renders,
  no ML predictions).
*/

export const ANALYTICS_TIME_RANGES = [
  { value: '1h', label: 'Last 1 hour', ms: 60 * 60 * 1000 },
  { value: '24h', label: 'Last 24 hours', ms: 24 * 60 * 60 * 1000 },
  { value: '7d', label: 'Last 7 days', ms: 7 * 24 * 60 * 60 * 1000 },
  { value: '30d', label: 'Last 30 days', ms: 30 * 24 * 60 * 60 * 1000 },
  { value: 'custom', label: 'Custom range', ms: null },
]

export const EVENT_CATEGORY_META = {
  registration: { label: 'Registration', color: '#0066FF', bg: 'rgba(0, 102, 255, 0.1)' },
  lifecycle: { label: 'Lifecycle', color: '#0891B2', bg: 'rgba(8, 145, 178, 0.1)' },
  removal: { label: 'Removal', color: '#64748B', bg: 'rgba(100, 116, 139, 0.12)' },
  security: { label: 'Security Alert', color: '#DC2626', bg: 'rgba(239, 68, 68, 0.11)' },
  isolation: { label: 'Isolation', color: '#7C3AED', bg: 'rgba(139, 92, 246, 0.12)' },
  incident: { label: 'Incident Action', color: '#2563EB', bg: 'rgba(37, 99, 235, 0.1)' },
  telemetry: { label: 'Telemetry', color: '#059669', bg: 'rgba(16, 185, 129, 0.1)' },
}

export const RISK_SCORE_WEIGHTS = {
  Low: 10,
  Medium: 25,
  High: 50,
  Critical: 80,
}

const SEVERITY_ORDER = { Low: 1, Medium: 2, High: 3, Critical: 4 }

export function resolveTimeWindow(range, customStart, customEnd, now = Date.now()) {
  if (range === 'custom' && customStart && customEnd) {
    const startMs = new Date(`${customStart}T00:00:00`).getTime()
    const endMs = new Date(`${customEnd}T23:59:59.999`).getTime()
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
      const duration = Math.max(60 * 1000, endMs - startMs)
      return {
        startMs,
        endMs,
        prevStartMs: startMs - duration,
        prevEndMs: startMs - 1,
        durationMs: duration,
        label: `${customStart} → ${customEnd}`,
      }
    }
  }

  const preset =
    ANALYTICS_TIME_RANGES.find((r) => r.value === range && r.ms) ||
    ANALYTICS_TIME_RANGES[1]
  const duration = preset.ms
  const startMs = now - duration
  return {
    startMs,
    endMs: now,
    prevStartMs: startMs - duration,
    prevEndMs: startMs - 1,
    durationMs: duration,
    label: preset.label,
  }
}

/*
  Normalizes legacy analytics event records (created before M13) so every record
  carries consistent device snapshot metadata, category, and optional risk/status.
*/
export function normalizeAnalyticsEvent(evt, deviceMap = {}) {
  const dev = deviceMap[evt.deviceId]
  const labelLower = String(evt.label || '').toLowerCase()

  let category = evt.category
  if (!category) {
    if (evt.kind === 'suspicious' || labelLower.includes('auth') || labelLower.includes('anomal') || labelLower.includes('spike')) {
      category = 'security'
    } else if (labelLower.includes('registered')) {
      category = 'registration'
    } else if (labelLower.includes('removed')) {
      category = 'removal'
    } else if (labelLower.includes('isolated')) {
      category = 'isolation'
    } else if (labelLower.includes('acknowledged') || labelLower.includes('resolved')) {
      category = 'incident'
    } else if (labelLower.includes('started') || labelLower.includes('shutdown') || labelLower.includes('restart') || labelLower.includes('restored')) {
      category = 'lifecycle'
    } else {
      category = 'telemetry'
    }
  }

  return {
    ...evt,
    category: EVENT_CATEGORY_META[category] ? category : 'telemetry',
    deviceName: evt.deviceName || dev?.name || evt.deviceId || 'Unknown Device',
    deviceCode: evt.deviceCode || dev?.code || 'N/A',
    deviceType: evt.deviceType || dev?.deviceType || dev?.type || 'IoT Device',
    zone: evt.zone || dev?.zone || 'Unassigned',
    description: evt.description || evt.label || 'Simulated event recorded',
    risk: evt.risk || (evt.kind === 'suspicious' ? 'Medium' : null),
    incidentStatus: evt.incidentStatus || null,
    isSample: Boolean(evt.isSample),
  }
}

export function computePercentDelta(current, previous) {
  if (!previous || previous <= 0) return null
  return Math.round(((current - previous) / previous) * 100)
}

export function matchesCommonFilters(record, filters) {
  if (filters.deviceId !== 'all' && record.deviceId !== filters.deviceId) {
    return false
  }
  if (filters.deviceType !== 'all' && record.deviceType !== filters.deviceType) {
    return false
  }
  if (filters.location !== 'all' && record.zone !== filters.location) {
    return false
  }
  if (filters.risk !== 'all') {
    const recRisk = record.risk || null
    if (!recRisk || recRisk !== filters.risk) return false
  }
  return true
}

export function filterAnalyticsEvents(events, filters, windowBounds) {
  return events.filter((evt) => {
    if (evt.timestampMs < windowBounds.startMs || evt.timestampMs > windowBounds.endMs) {
      return false
    }
    if (filters.category !== 'all' && evt.category !== filters.category) {
      return false
    }
    return matchesCommonFilters(evt, filters)
  })
}

export function filterAnalyticsIncidents(incidents, filters, windowBounds, deviceMap) {
  return incidents.filter((inc) => {
    if (inc.timestampMs < windowBounds.startMs || inc.timestampMs > windowBounds.endMs) {
      return false
    }
    if (filters.deviceId !== 'all' && inc.deviceId !== filters.deviceId) {
      return false
    }
    const dev = deviceMap[inc.deviceId]
    if (filters.deviceType !== 'all' && (dev?.deviceType || dev?.type || inc.deviceType) !== filters.deviceType) {
      return false
    }
    if (filters.location !== 'all' && (dev?.zone || inc.zone) !== filters.location) {
      return false
    }
    if (filters.risk !== 'all' && inc.risk !== filters.risk) {
      return false
    }
    return true
  })
}

/*
  Builds time-bucketed data for the interactive Network Activity AreaChart.
  Includes raw bucket events so clicking any spike displays matching records.
*/
export function buildActivitySeries(events, windowBounds, range) {
  const duration = windowBounds.endMs - windowBounds.startMs
  const MIN = 60 * 1000
  const HOUR = 60 * MIN
  const DAY = 24 * HOUR

  let bucketCount = 12
  if (range === '1h') bucketCount = 12 // 5-min buckets
  else if (range === '24h') bucketCount = 12 // 2-hour buckets
  else if (range === '7d') bucketCount = 14 // 12-hour buckets
  else if (range === '30d') bucketCount = 15 // 2-day buckets
  else if (duration <= 2 * HOUR) bucketCount = 12
  else if (duration <= 2 * DAY) bucketCount = 12
  else bucketCount = 14

  const bucketMs = Math.max(1000, duration / bucketCount)
  const formatLabel = (ms) => {
    const d = new Date(ms)
    if (duration <= 36 * HOUR) {
      return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    }
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  }

  const buckets = Array.from({ length: bucketCount }, (_, i) => {
    const startMs = windowBounds.startMs + i * bucketMs
    const endMs = startMs + bucketMs
    return {
      index: i,
      label: formatLabel(startMs),
      startMs,
      endMs,
      normal: 0,
      suspicious: 0,
      total: 0,
      events: [],
    }
  })

  events.forEach((evt) => {
    if (evt.timestampMs < windowBounds.startMs || evt.timestampMs > windowBounds.endMs) {
      return
    }
    const rawIdx = Math.floor((evt.timestampMs - windowBounds.startMs) / bucketMs)
    const idx = Math.max(0, Math.min(bucketCount - 1, rawIdx))
    if (evt.kind === 'suspicious') buckets[idx].suspicious += 1
    else buckets[idx].normal += 1
    buckets[idx].total += 1
    buckets[idx].events.push(evt)
  })

  return buckets
}

/*
  Builds rule-based simulated risk trend series directly from incidents.
  Formula per bucket: sum(riskWeight) capped at 100, with 10-100 scale.
*/
export function buildRiskTrendSeries(incidents, windowBounds, range) {
  const duration = windowBounds.endMs - windowBounds.startMs
  const bucketCount = range === '1h' ? 6 : range === '24h' ? 8 : range === '7d' ? 7 : 10
  const bucketMs = Math.max(1000, duration / bucketCount)

  const formatLabel = (ms) => {
    const d = new Date(ms)
    if (duration <= 36 * 60 * 60 * 1000) {
      return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    }
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  }

  const buckets = Array.from({ length: bucketCount }, (_, i) => {
    const startMs = windowBounds.startMs + i * bucketMs
    return {
      label: formatLabel(startMs),
      startMs,
      endMs: startMs + bucketMs,
      score: 0,
      incidents: 0,
      breakdown: { Low: 0, Medium: 0, High: 0, Critical: 0 },
    }
  })

  incidents.forEach((inc) => {
    if (inc.timestampMs < windowBounds.startMs || inc.timestampMs > windowBounds.endMs) {
      return
    }
    const rawIdx = Math.floor((inc.timestampMs - windowBounds.startMs) / bucketMs)
    const idx = Math.max(0, Math.min(bucketCount - 1, rawIdx))
    const weight = RISK_SCORE_WEIGHTS[inc.risk] || 15
    buckets[idx].score = Math.min(100, buckets[idx].score + weight)
    buckets[idx].incidents += 1
    buckets[idx].breakdown[inc.risk] = (buckets[idx].breakdown[inc.risk] || 0) + 1
  })

  return buckets
}

/*
  Threat distribution donut buckets (Low, Medium, High, Critical) from filtered incidents.
*/
export function buildThreatDistribution(incidents) {
  const counts = { Low: 0, Medium: 0, High: 0, Critical: 0 }
  incidents.forEach((inc) => {
    if (counts[inc.risk] !== undefined) counts[inc.risk] += 1
  })
  return [
    { name: 'Low', value: counts.Low, color: '#0066FF' },
    { name: 'Medium', value: counts.Medium, color: '#F59E0B' },
    { name: 'High', value: counts.High, color: '#EA580C' },
    { name: 'Critical', value: counts.Critical, color: '#DC2626' },
  ]
}

/*
  Mutually exclusive Device Health buckets + separate Operational & Isolation counts
  so devices are never double-counted in a single chart.
*/
export function buildDeviceHealthBreakdown(devices) {
  const health = { healthy: 0, warning: 0, fault: 0, unknown: 0 }
  const operational = { online: 0, transitioning: 0, offline: 0 }
  const isolation = { isolated: 0, connected: 0 }

  devices.forEach((d) => {
    // Health (mutually exclusive — never counts unknown backend devices as healthy!)
    if (d.health === 'unknown') health.unknown += 1
    else if (d.health === 'fault') health.fault += 1
    else if (d.health === 'warning') health.warning += 1
    else health.healthy += 1

    // Operational (mutually exclusive)
    if (d.operationalStatus === 'offline' || d.operationalStatus === 'shutting_down') {
      operational.offline += 1
    } else if (d.operationalStatus === 'starting' || d.operationalStatus === 'restarting') {
      operational.transitioning += 1
    } else {
      operational.online += 1
    }

    // Isolation (independent)
    if (d.isolated) isolation.isolated += 1
    else isolation.connected += 1
  })

  const healthChart = [
    { name: 'Healthy', value: health.healthy, color: '#10B981' },
    { name: 'Warnings', value: health.warning, color: '#F59E0B' },
    { name: 'Faulty', value: health.fault, color: '#EF4444' },
  ]
  if (health.unknown > 0) {
    healthChart.push({ name: 'Awaiting data', value: health.unknown, color: '#64748B' })
  }

  return {
    total: devices.length,
    healthChart,
    operationalChart: [
      { name: 'Online', value: operational.online, color: '#0066FF' },
      { name: 'Transitioning', value: operational.transitioning, color: '#00D4FF' },
      { name: 'Offline', value: operational.offline, color: '#64748B' },
    ],
    isolation,
  }
}

/*
  Ranks devices (including removed devices preserved in incident records!)
  by recorded incident count and highest severity.
*/
export function buildMostAffectedDevices(incidents) {
  const map = new Map()
  incidents.forEach((inc) => {
    const key = inc.deviceId || inc.deviceCode || inc.deviceName
    if (!map.has(key)) {
      map.set(key, {
        deviceId: inc.deviceId,
        name: inc.deviceName || 'Unknown Device',
        code: inc.deviceCode || 'N/A',
        count: 0,
        highestRisk: 'Low',
      })
    }
    const entry = map.get(key)
    entry.count += 1
    if ((SEVERITY_ORDER[inc.risk] || 0) > (SEVERITY_ORDER[entry.highestRisk] || 0)) {
      entry.highestRisk = inc.risk
    }
  })

  return Array.from(map.values())
    .sort((a, b) => b.count - a.count || (SEVERITY_ORDER[b.highestRisk] || 0) - (SEVERITY_ORDER[a.highestRisk] || 0))
    .slice(0, 8)
}

/*
  Builds a 7 (days) × 24 (hours) heatmap distinguishing:
  - hasData: false (outside recorded event coverage span → "No recorded data")
  - hasData: true, count: 0 ("Zero activity recorded")
  - hasData: true, count > 0 (activity intensity scaled by maxCount)
*/
export function buildActivityHeatmap(events) {
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const grid = Array.from({ length: 7 }, (_, dayIdx) => ({
    dayIdx,
    dayLabel: DAYS[dayIdx],
    cells: Array.from({ length: 24 }, (_, hour) => ({
      dayIdx,
      dayLabel: DAYS[dayIdx],
      hour,
      total: 0,
      normal: 0,
      suspicious: 0,
      hasData: false,
    })),
  }))

  if (events.length === 0) {
    return { rows: grid, maxCount: 0, hasAnyData: false }
  }

  // Mark every day+hour within the observed [earliestEvent, latestEvent] span as covered data
  let minMs = Infinity
  let maxMs = -Infinity
  events.forEach((evt) => {
    if (evt.timestampMs < minMs) minMs = evt.timestampMs
    if (evt.timestampMs > maxMs) maxMs = evt.timestampMs
  })

  const HOUR_MS = 60 * 60 * 1000
  const spanHours = Math.min(7 * 24, Math.ceil((maxMs - minMs) / HOUR_MS) + 1)
  const startFloor = Math.floor(minMs / HOUR_MS) * HOUR_MS
  for (let i = 0; i < spanHours; i += 1) {
    const d = new Date(startFloor + i * HOUR_MS)
    grid[d.getDay()].cells[d.getHours()].hasData = true
  }

  let maxCount = 0
  events.forEach((evt) => {
    const d = new Date(evt.timestampMs)
    const cell = grid[d.getDay()].cells[d.getHours()]
    cell.hasData = true
    cell.total += 1
    if (evt.kind === 'suspicious') cell.suspicious += 1
    else cell.normal += 1
    if (cell.total > maxCount) maxCount = cell.total
  })

  return { rows: grid, maxCount, hasAnyData: true }
}

/*
  Generates deterministic 30-day sample history records with fixed IDs so
  clicking "Load Sample History" twice never creates duplicate records.
*/
export function createSampleHistoryRecords(devices) {
  const now = Date.now()
  const HOUR = 60 * 60 * 1000
  const DAY = 24 * HOUR

  const pool =
    devices.length > 0
      ? devices
      : [
          { id: 'smart-camera', name: 'Smart Camera', code: 'CAM-01', deviceType: 'Smart Camera', zone: 'North Entrance' },
          { id: 'smart-lock', name: 'Smart Lock', code: 'LCK-04', deviceType: 'Smart Lock', zone: 'Main Lobby' },
          { id: 'temperature-sensor', name: 'Temperature Sensor', code: 'TMP-07', deviceType: 'Temperature Sensor', zone: 'Server Room A' },
          { id: 'industrial-sensor', name: 'Industrial Sensor', code: 'IND-12', deviceType: 'Industrial Sensor', zone: 'Bay B Controller' },
        ]

  const sampleEvents = []
  const sampleIncidents = []

  // Deterministic pseudo-random helper so repeated calls produce identical IDs & layout
  const pseudo = (seed) => {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
    return x - Math.floor(x)
  }

  for (let d = 1; d <= 29; d += 1) {
    const baseMs = now - d * DAY
    const count = 3 + Math.floor(pseudo(d * 3.1) * 4)

    for (let k = 0; k < count; k += 1) {
      const dev = pool[(d + k) % pool.length]
      const hour = Math.floor(pseudo(d * 17 + k * 7) * 24)
      const ts = baseMs + hour * HOUR
      const isSuspicious = (d % 3 === 0 && k === 0) || (d % 5 === 0 && k === 1)

      if (isSuspicious) {
        const risk = d % 10 === 0 ? 'Critical' : d % 6 === 0 ? 'High' : d % 3 === 0 ? 'Medium' : 'Low'
        const status = d > 10 ? 'Resolved' : d > 4 ? 'Acknowledged' : 'Open'
        const title =
          risk === 'Critical'
            ? 'Sample unauthorized access burst'
            : risk === 'High'
              ? 'Sample outbound bitrate anomaly'
              : 'Sample reporting frequency spike'

        sampleEvents.push({
          id: `sample-evt-d${d}-k${k}`,
          timestampMs: ts,
          kind: 'suspicious',
          category: 'security',
          deviceId: dev.id,
          deviceName: dev.name,
          deviceCode: dev.code,
          deviceType: dev.deviceType || dev.type || 'IoT Device',
          zone: dev.zone || 'Simulation Zone',
          label: title,
          description: `[Sample] Simulated ${risk.toLowerCase()} security event recorded on ${dev.name}.`,
          risk,
          incidentStatus: status,
          isSample: true,
        })

        sampleIncidents.push({
          id: `sample-inc-d${d}-k${k}`,
          incidentId: `SMP-${100 + d * 10 + k}`,
          deviceId: dev.id,
          deviceName: dev.name,
          deviceCode: dev.code,
          title,
          description: `[Sample History] Deterministic demonstration incident generated for 30-day analytics preview.`,
          flaggedReason: 'Rule-based sample anomaly used strictly to demonstrate historical trends.',
          expectedBehaviour: 'Routine simulated heartbeat interval',
          observedBehaviour: 'Sample spike above configured reporting baseline',
          recommendation: 'Review historical trend or clear sample history from Analytics.',
          timestampMs: ts,
          risk,
          status,
          isUnread: false,
          isSample: true,
          timeline: [
            {
              id: `sample-tl-d${d}-k${k}`,
              action: 'Sample incident loaded',
              detail: 'Explicitly loaded for 30-day analytics demonstration.',
              timestampMs: ts,
            },
          ],
        })
      } else {
        sampleEvents.push({
          id: `sample-evt-d${d}-k${k}`,
          timestampMs: ts,
          kind: 'normal',
          category: k === 1 ? 'lifecycle' : 'telemetry',
          deviceId: dev.id,
          deviceName: dev.name,
          deviceCode: dev.code,
          deviceType: dev.deviceType || dev.type || 'IoT Device',
          zone: dev.zone || 'Simulation Zone',
          label: k === 1 ? 'Sample scheduled check-in' : 'Sample routine telemetry',
          description: `[Sample] Routine simulated communication from ${dev.name} (${dev.code}).`,
          risk: null,
          incidentStatus: null,
          isSample: true,
        })
      }
    }
  }

  return { sampleEvents, sampleIncidents }
}

function escapeCsvCell(value) {
  const str = String(value ?? '')
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function exportEventsToCsv(events, filename = 'sentinel-analytics-events.csv') {
  const headers = [
    'Timestamp',
    'Device Name',
    'Device ID',
    'Device Type',
    'Location',
    'Category',
    'Kind',
    'Description',
    'Risk Severity',
    'Incident Status',
    'Record Source',
  ]

  const rows = events.map((evt) => [
    new Date(evt.timestampMs).toISOString(),
    evt.deviceName,
    evt.deviceCode,
    evt.deviceType,
    evt.zone,
    EVENT_CATEGORY_META[evt.category]?.label || evt.category,
    evt.kind,
    evt.description,
    evt.risk || '',
    evt.incidentStatus || '',
    evt.isSample ? 'Sample History' : 'Simulation',
  ])

  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\r\n')

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}