/*
  Frontend API wrappers & adapter for SENTINEL B10.1 Security Alerts.
  Backend risk_level, status, reasons, and occurrence counts are authoritative —
  the frontend never computes competing risk scores.
*/

import { apiRequest } from './apiClient.js'

const RISK_MAP = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
  unknown: 'Low',
}

const STATUS_MAP = {
  active: 'Open',
  acknowledged: 'Acknowledged',
  resolved: 'Resolved',
}

export function mapBackendAlertToUi(raw) {
  const riskKey = String(raw.risk_level || 'unknown').toLowerCase()
  const statusKey = String(raw.status || 'active').toLowerCase()
  const createdMs = Date.parse(raw.timestamp) || Date.now()
  const lastSeenMs = Date.parse(raw.last_seen_at) || createdMs

  return {
    id: raw.alert_id,
    incidentId: raw.alert_id,
    deviceId: raw.device_id,
    deviceCode: raw.device_id,
    deviceName: raw.device_name || raw.device_id,
    deviceType: raw.device_type || 'IoT Device',
    riskLevel: riskKey, // authoritative backend lowercase key: high|medium|low|unknown
    risk: RISK_MAP[riskKey] || 'Medium',
    title: raw.reason?.length > 72 ? `${raw.reason.slice(0, 69)}…` : raw.reason || 'Security alert',
    description: raw.reason || 'Unusual device activity detected.',
    flaggedReason: raw.reason || 'Flagged by backend risk assessment.',
    recommendation: raw.recommended_action || 'Inspect this device and verify its recent readings.',
    detectionMethod: raw.detection_method || 'unavailable',
    occurrenceCount: Number(raw.occurrence_count || 1),
    statusKey, // active | acknowledged | resolved
    status: STATUS_MAP[statusKey] || 'Open',
    isUnread: statusKey === 'active',
    timestamp: raw.timestamp,
    timestampMs: createdMs,
    lastSeenAt: raw.last_seen_at,
    lastSeenMs,
    acknowledgedAt: raw.acknowledged_at || null,
    resolvedAt: raw.resolved_at || null,
    isBackendAlert: true,
    timeline: [
      {
        id: `${raw.alert_id}-created`,
        action: 'First detected',
        detail: `Recorded ${raw.occurrence_count || 1} time(s) via ${raw.detection_method || 'monitoring'}.`,
        timestampMs: createdMs,
      },
      ...(lastSeenMs > createdMs
        ? [
            {
              id: `${raw.alert_id}-last`,
              action: 'Last detected',
              detail: `Latest matching reading received (total occurrences: ${raw.occurrence_count || 1}).`,
              timestampMs: lastSeenMs,
            },
          ]
        : []),
      ...(raw.acknowledged_at
        ? [
            {
              id: `${raw.alert_id}-ack`,
              action: 'Acknowledged',
              detail: 'Alert reviewed by account owner.',
              timestampMs: Date.parse(raw.acknowledged_at) || lastSeenMs,
            },
          ]
        : []),
      ...(raw.resolved_at
        ? [
            {
              id: `${raw.alert_id}-res`,
              action: 'Resolved',
              detail: 'Alert marked resolved by account owner.',
              timestampMs: Date.parse(raw.resolved_at) || lastSeenMs,
            },
          ]
        : []),
    ],
  }
}

export function listBackendAlerts({ status, riskLevel, deviceId, limit = 100, offset = 0 } = {}, { signal } = {}) {
  const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  if (status && status !== 'all') qs.set('status', status)
  if (riskLevel && riskLevel !== 'all') qs.set('risk_level', riskLevel.toLowerCase())
  if (deviceId && deviceId !== 'all') qs.set('device_id', deviceId)
  return apiRequest(`/alerts?${qs.toString()}`, { method: 'GET', signal })
}

export function getBackendAlertSummary({ signal } = {}) {
  return apiRequest('/alerts/summary', { method: 'GET', signal })
}

export function getBackendAlert(alertId, { signal } = {}) {
  return apiRequest(`/alerts/${encodeURIComponent(alertId)}`, { method: 'GET', signal })
}

export function acknowledgeBackendAlert(alertId) {
  return apiRequest(`/alerts/${encodeURIComponent(alertId)}/acknowledge`, {
    method: 'PATCH',
  })
}

export function resolveBackendAlert(alertId) {
  return apiRequest(`/alerts/${encodeURIComponent(alertId)}/resolve`, {
    method: 'PATCH',
  })
}
