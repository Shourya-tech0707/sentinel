/*
  Configuration, seeded simulated alerts/incidents, and timestamped event
  records for SENTINEL's Security Command Centre (/dashboard).
  All metrics, detections, and alerts are strictly frontend simulations.
*/

export const DASHBOARD_SECTIONS = [
  { id: 'overview', label: 'Overview', title: 'Home Overview' },
  { id: 'devices', label: 'My Devices', title: 'My Devices' },
  { id: 'alerts', label: 'Alerts', title: 'Alerts' },
  { id: 'analytics', label: 'Analytics', title: 'Analytics' },
  { id: 'settings', label: 'Settings', title: 'Settings' },
]

export const TIME_RANGE_OPTIONS = [
  { value: '1h', label: 'Last hour' },
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d', label: 'Last 7 days' },
]

/* Risk palette: internal keys preserved, user-facing labels simplified */
export const INCIDENT_RISK_META = {
  Low: {
    label: 'Information',
    shortLabel: 'Info',
    rank: 1,
    color: '#0066FF',
    softBg: 'rgba(0, 102, 255, 0.11)',
    border: 'rgba(0, 102, 255, 0.3)',
  },
  Medium: {
    label: 'Needs attention',
    shortLabel: 'Attention',
    rank: 2,
    color: '#D97706',
    softBg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.42)',
  },
  High: {
    label: 'High priority',
    shortLabel: 'High',
    rank: 3,
    color: '#EA580C',
    softBg: 'rgba(249, 115, 22, 0.14)',
    border: 'rgba(249, 115, 22, 0.42)',
  },
  Critical: {
    label: 'Immediate action required',
    shortLabel: 'Immediate',
    rank: 4,
    color: '#DC2626',
    softBg: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(239, 68, 68, 0.44)',
  },
}

/* Highest-priority unresolved alerts always float to the top */
export function sortAlertsByPriority(alerts) {
  return [...alerts].sort((a, b) => {
    const aOpen = a.status === 'Resolved' ? 0 : 1
    const bOpen = b.status === 'Resolved' ? 0 : 1
    if (aOpen !== bOpen) return bOpen - aOpen

    const rankDiff =
      (INCIDENT_RISK_META[b.risk]?.rank || 0) -
      (INCIDENT_RISK_META[a.risk]?.rank || 0)
    if (rankDiff !== 0) return rankDiff

    return (b.timestampMs || 0) - (a.timestampMs || 0)
  })
}

export const INCIDENT_STATUS_META = {
  Open: {
    label: 'Open',
    color: '#DC2626',
    softBg: 'rgba(239, 68, 68, 0.1)',
    border: 'rgba(239, 68, 68, 0.28)',
  },
  Acknowledged: {
    label: 'Acknowledged',
    color: '#0066FF',
    softBg: 'rgba(0, 102, 255, 0.11)',
    border: 'rgba(0, 102, 255, 0.28)',
  },
  Resolved: {
    label: 'Resolved',
    color: '#047857',
    softBg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.32)',
  },
}

export const INCIDENT_DATE_OPTIONS = [
  { value: 'all', label: 'All Time' },
  { value: '1h', label: 'Last hour' },
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d', label: 'Last 7 days' },
]

export function createInitialAlerts() {
  const now = Date.now()
  return [
    {
      id: 'alert-ind-1',
      incidentId: 'INC-1004',
      deviceId: 'industrial-sensor',
      deviceName: 'Industrial Sensor',
      deviceCode: 'IND-12',
      title: 'Unauthorized access attempt',
      description:
        'Multiple unrecognized authentication requests were flagged on the Bay B controller port.',
      flaggedReason:
        'Repeated failed authentication attempts exceeded the simulated security threshold within a short window.',
      expectedBehaviour: 'Authenticated commands from registered operator sessions only',
      observedBehaviour: '9 failed authentication attempts in 60 seconds (simulated)',
      recommendation:
        'Verify controller credentials, inspect device telemetry, and consider isolating the node until reviewed.',
      timestampMs: now - 4 * 60 * 1000,
      risk: 'Critical',
      status: 'Open',
      isUnread: true,
      timeline: [
        {
          id: 'tl-ind-1',
          action: 'Incident detected (simulated)',
          detail: 'Flagged 9 failed auth attempts on Bay B Controller port.',
          timestampMs: now - 4 * 60 * 1000,
        },
      ],
    },
    {
      id: 'alert-tmp-1',
      incidentId: 'INC-1003',
      deviceId: 'temperature-sensor',
      deviceName: 'Temperature Sensor',
      deviceCode: 'TMP-07',
      title: 'Abnormal reporting frequency',
      description:
        'Server Room A sensor began sending readings significantly faster than its configured interval.',
      flaggedReason:
        'The device is sending readings significantly more frequently than its configured interval.',
      expectedBehaviour: 'One reading every 10 seconds',
      observedBehaviour: '30 readings within 10 seconds (simulated)',
      recommendation:
        'Check for noisy sensor firmware loops, restart the simulated device, or monitor closely.',
      timestampMs: now - 16 * 60 * 1000,
      risk: 'Medium',
      status: 'Open',
      isUnread: true,
      timeline: [
        {
          id: 'tl-tmp-1',
          action: 'Incident detected (simulated)',
          detail: 'Observed 30 readings within 10s vs expected 1 reading per 10s.',
          timestampMs: now - 16 * 60 * 1000,
        },
      ],
    },
    {
      id: 'alert-cam-1',
      incidentId: 'INC-1002',
      deviceId: 'smart-camera',
      deviceName: 'Smart Camera',
      deviceCode: 'CAM-01',
      title: 'Elevated outbound bitrate spike',
      description:
        'North Entrance camera briefly transmitted above its usual simulated video bandwidth envelope.',
      flaggedReason:
        'Simulated outbound traffic jumped to more than 3× the normal baseline during low-motion hours.',
      expectedBehaviour: 'Steady 2.4 Mbps encrypted stream',
      observedBehaviour: '7.6 Mbps sustained burst for 2 minutes (simulated)',
      recommendation:
        'Confirm whether high-resolution motion recording was intentionally triggered.',
      timestampMs: now - 2 * 60 * 60 * 1000,
      risk: 'High',
      status: 'Acknowledged',
      isUnread: false,
      timeline: [
        {
          id: 'tl-cam-1',
          action: 'Incident detected (simulated)',
          detail: 'Bitrate spike recorded on North Entrance stream.',
          timestampMs: now - 2 * 60 * 60 * 1000,
        },
        {
          id: 'tl-cam-2',
          action: 'Alert acknowledged',
          detail: 'Marked for review by demo operator.',
          timestampMs: now - 110 * 60 * 1000,
        },
      ],
    },
    {
      id: 'alert-pwr-1',
      incidentId: 'INC-1001',
      deviceId: 'energy-meter',
      deviceName: 'Smart Energy Meter',
      deviceCode: 'PWR-03',
      title: 'Heartbeat lost — device offline',
      description:
        'Utility Panel C energy meter completed a simulated shutdown and stopped sending readings.',
      flaggedReason:
        'No simulated heartbeat packet was received within the expected reporting window.',
      expectedBehaviour: 'Heartbeat packet every 30 seconds',
      observedBehaviour: '0 packets received since shutdown (simulated)',
      recommendation:
        'Confirm power availability or use Start Device to bring the simulated node back online.',
      timestampMs: now - 5 * 60 * 60 * 1000,
      risk: 'Low',
      status: 'Resolved',
      isUnread: false,
      timeline: [
        {
          id: 'tl-pwr-1',
          action: 'Incident detected (simulated)',
          detail: 'Device transitioned to Offline state.',
          timestampMs: now - 5 * 60 * 60 * 1000,
        },
        {
          id: 'tl-pwr-2',
          action: 'Marked as resolved',
          detail: 'Scheduled maintenance confirmed in simulation log.',
          timestampMs: now - 4 * 60 * 60 * 1000,
        },
      ],
    },
  ]
}

/*
  Normalizes saved alerts loaded from IndexedDB so records created before
  Milestone 11 gain complete incident IDs, comparison fields, and timelines.
*/
export function normalizeIncident(alert, fallbackNumber = 1000) {
  const timestampMs = alert.timestampMs || Date.now()
  const incidentId = alert.incidentId || `INC-${fallbackNumber}`
  const timeline =
    Array.isArray(alert.timeline) && alert.timeline.length > 0
      ? alert.timeline
      : [
          {
            id: `tl-init-${alert.id}`,
            action: 'Incident detected (simulated)',
            detail: alert.description || 'Simulated security anomaly recorded.',
            timestampMs,
          },
        ]

  return {
    ...alert,
    incidentId,
    timestampMs,
    risk: INCIDENT_RISK_META[alert.risk] ? alert.risk : 'Medium',
    status: INCIDENT_STATUS_META[alert.status] ? alert.status : 'Open',
    isUnread: Boolean(alert.isUnread),
    flaggedReason:
      alert.flaggedReason ||
      'Observed simulated device telemetry deviated from its configured baseline.',
    expectedBehaviour:
      alert.expectedBehaviour || 'Steady telemetry within configured reporting interval',
    observedBehaviour:
      alert.observedBehaviour || 'Abnormal simulated event burst recorded',
    recommendation:
      alert.recommendation || 'Inspect the affected device and acknowledge or resolve after review.',
    timeline,
  }
}

export function getNextIncidentCode(alerts) {
  let maxNum = 1000
  for (let i = 0; i < alerts.length; i += 1) {
    const match = String(alerts[i].incidentId || '').match(/(\d+)$/)
    if (match) {
      const parsed = Number(match[1])
      if (parsed > maxNum) maxNum = parsed
    }
  }
  return `INC-${maxNum + 1}`
}

function escapeCsvCell(value) {
  const str = String(value ?? '')
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function exportIncidentsToCsv(incidents, filename = 'sentinel-simulated-incidents.csv') {
  const headers = [
    'Incident ID',
    'Device Name',
    'Device ID',
    'Alert Title',
    'Severity',
    'Description',
    'Timestamp',
    'Resolution Status',
    'Source',
  ]

  const rows = incidents.map((inc) => [
    inc.incidentId,
    inc.deviceName,
    inc.deviceCode,
    inc.title,
    inc.risk,
    inc.description,
    new Date(inc.timestampMs).toISOString(),
    inc.status,
    'Simulated',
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

/*
  Deterministic seeded event records spanning 7 days so the analytics chart
  is always computed directly from actual event records (never hardcoded bars).
*/
export function createInitialAnalyticsEvents() {
  const now = Date.now()
  const MIN = 60 * 1000
  const HOUR = 60 * MIN
  const DAY = 24 * HOUR
  const events = []
  let seq = 1

  const add = (offsetMs, kind, deviceId, label) => {
    events.push({
      id: `sim-evt-${seq++}`,
      timestampMs: now - offsetMs,
      kind, // 'normal' | 'suspicious'
      deviceId,
      label,
    })
  }

  ;[
    [3, 'suspicious', 'industrial-sensor', 'Auth failure burst'],
    [6, 'normal', 'smart-camera', 'Heartbeat OK'],
    [8, 'normal', 'smart-lock', 'Keypad verified'],
    [11, 'suspicious', 'temperature-sensor', 'Frequency spike'],
    [14, 'normal', 'smart-camera', 'Stream OK'],
    [18, 'normal', 'smart-lock', 'Bolt locked'],
    [22, 'suspicious', 'temperature-sensor', 'High report rate'],
    [25, 'normal', 'smart-camera', 'Motion metadata'],
    [28, 'normal', 'industrial-sensor', 'Telemetry ping'],
    [33, 'normal', 'smart-lock', 'Heartbeat OK'],
    [37, 'normal', 'smart-camera', 'Heartbeat OK'],
    [41, 'suspicious', 'industrial-sensor', 'Unknown port ping'],
    [45, 'normal', 'smart-lock', 'Heartbeat OK'],
    [49, 'normal', 'temperature-sensor', 'Temp reading'],
    [53, 'normal', 'smart-camera', 'Stream OK'],
    [56, 'normal', 'energy-meter', 'Final heartbeat'],
  ].forEach(([mins, kind, dev, label]) => add(mins * MIN, kind, dev, label))

  for (let h = 1; h < 24; h += 1) {
    const normalCount = 2 + (h % 3)
    for (let k = 0; k < normalCount; k += 1) {
      add(
        h * HOUR + k * 14 * MIN,
        'normal',
        k % 2 === 0 ? 'smart-camera' : 'smart-lock',
        'Routine check-in',
      )
    }
    if (h % 3 === 0 || h === 2 || h === 5) {
      add(
        h * HOUR + 22 * MIN,
        'suspicious',
        h % 2 === 0 ? 'temperature-sensor' : 'industrial-sensor',
        'Simulated anomaly',
      )
    }
  }

  for (let d = 1; d < 7; d += 1) {
    const normals = 9 + ((d * 3) % 6)
    const suspicious = d % 2 === 0 ? 3 : 1
    for (let k = 0; k < normals; k += 1) {
      add(
        d * DAY + (k * 2 + 1) * HOUR,
        'normal',
        k % 2 === 0 ? 'smart-camera' : 'smart-lock',
        'Daily telemetry',
      )
    }
    for (let s = 0; s < suspicious; s += 1) {
      add(
        d * DAY + (s * 5 + 3) * HOUR,
        'suspicious',
        s % 2 === 0 ? 'temperature-sensor' : 'industrial-sensor',
        'Flagged spike',
      )
    }
  }

  return events
}

/*
  Aggregates raw timestamped simulated event records into chart buckets
  for '1h', '24h', or '7d'.
*/
export function buildActivityBuckets(events, range) {
  const now = Date.now()
  const MIN = 60 * 1000
  const HOUR = 60 * MIN
  const DAY = 24 * HOUR

  let bucketCount = 6
  let bucketMs = 10 * MIN
  let formatLabel = (startMs, idx) => `${(bucketCount - idx) * 10}m`

  if (range === '24h') {
    bucketCount = 8
    bucketMs = 3 * HOUR
    formatLabel = (startMs) => {
      const hour = new Date(startMs).getHours()
      return `${hour.toString().padStart(2, '0')}:00`
    }
  } else if (range === '7d') {
    bucketCount = 7
    bucketMs = DAY
    formatLabel = (startMs) =>
      new Date(startMs).toLocaleDateString(undefined, { weekday: 'short' })
  }

  const windowStart = now - bucketCount * bucketMs
  const buckets = Array.from({ length: bucketCount }, (_, i) => {
    const start = windowStart + i * bucketMs
    return {
      label: formatLabel(start, i),
      normal: 0,
      suspicious: 0,
    }
  })

  for (let i = 0; i < events.length; i += 1) {
    const evt = events[i]
    if (evt.timestampMs < windowStart || evt.timestampMs > now + 1000) continue
    const rawIdx = Math.floor((evt.timestampMs - windowStart) / bucketMs)
    const idx = Math.max(0, Math.min(bucketCount - 1, rawIdx))
    if (evt.kind === 'suspicious') {
      buckets[idx].suspicious += 1
    } else {
      buckets[idx].normal += 1
    }
  }

  return buckets
}

export function formatRelativeTime(timestampMs) {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000))
  if (diffSec < 45) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  return `${diffDay}d ago`
}

export function formatFullTimestamp(timestampMs) {
  return new Date(timestampMs).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
