/*
  Frontend device management API wrappers & snake_case <-> UI adapter.
  Backend responses are the authoritative source for registered accounts.
  Never sends system-managed fields (owner_id, device_id, status, health,
  risk_level, created_at, updated_at, last_seen).
*/

import { getDeviceTypeTemplate } from '../data/simulatedDevices.js'
import { apiRequest } from './apiClient.js'

function formatLastSeen(isoValue) {
  if (!isoValue) return 'No activity yet'
  const date = new Date(isoValue)
  if (Number.isNaN(date.getTime())) return 'No activity yet'
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/*
  Adapts a backend DeviceResponse object (snake_case) to the shape expected by
  existing DeviceCard, DeviceGrid, DashboardTopology, and DeviceDetails views.
  Honest defaults: no fabricated readings, no random activity, no fake events.
*/
export function mapBackendDeviceToUi(raw) {
  const template = getDeviceTypeTemplate(raw.device_type)
  const isUnknownHealth = !raw.health || raw.health === 'unknown'
  const isUnknownRisk = !raw.risk_level || raw.risk_level === 'unknown'
  const hasSeen = Boolean(raw.last_seen)

  return {
    id: raw.device_id,
    code: raw.device_id,
    name: raw.name,
    type: template.category,
    deviceType: raw.device_type,
    artworkId: template.artworkId,
    zone: raw.location,
    reportingInterval: raw.reporting_interval,
    description: hasSeen
      ? `${raw.device_type} registered at ${raw.location}. Reports every ${raw.reporting_interval}s.`
      : `${raw.device_type} registered at ${raw.location}. Waiting for first device reading (expected every ${raw.reporting_interval}s).`,
    operationalStatus: raw.status || 'offline',
    health: isUnknownHealth ? 'unknown' : raw.health,
    securityRisk: isUnknownRisk ? 'unknown' : raw.risk_level,
    isolated: raw.status === 'isolated',
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    lastSeen: raw.last_seen,
    isBackendDevice: true,
    readings: [
      { key: 'health', label: 'Health', value: isUnknownHealth ? 'Awaiting data' : raw.health, abnormal: raw.health === 'warning' || raw.health === 'fault' },
      { key: 'risk', label: 'Risk', value: isUnknownRisk ? 'Not assessed' : raw.risk_level, abnormal: raw.risk_level === 'high' || raw.risk_level === 'medium' },
      { key: 'seen', label: 'Last Seen', value: hasSeen ? formatLastSeen(raw.last_seen) : 'Waiting…', abnormal: false },
    ],
    normalReadings: [],
    offlineReadings: [],
    abnormalReadings: [],
    activity: [],
    events: [
      {
        id: `reg-${raw.device_id}`,
        time: formatLastSeen(raw.created_at),
        title: 'Registered in SENTINEL',
        detail: hasSeen
          ? `Saved to SQLite. Last reading received ${formatLastSeen(raw.last_seen)}.`
          : `Saved to SQLite. Waiting for first device reading (every ${raw.reporting_interval}s).`,
        tone: hasSeen ? 'normal' : 'startup',
      },
    ],
  }
}

export function listBackendDevices({ search, deviceType, status } = {}) {
  const params = new URLSearchParams()
  if (search && search.trim()) params.set('search', search.trim())
  if (deviceType && deviceType !== 'All') params.set('device_type', deviceType)
  if (status && status !== 'all') params.set('status', status)
  const qs = params.toString()
  return apiRequest(`/devices${qs ? `?${qs}` : ''}`, { method: 'GET' })
}

export function getBackendDeviceSummary() {
  return apiRequest('/devices/summary', { method: 'GET' })
}

export function getBackendDevice(deviceId) {
  return apiRequest(`/devices/${encodeURIComponent(deviceId)}`, { method: 'GET' })
}

export function createBackendDevice({ name, deviceType, zone, reportingInterval }) {
  return apiRequest('/devices', {
    method: 'POST',
    body: {
      name: name.trim(),
      device_type: deviceType,
      location: zone.trim(),
      reporting_interval: Number(reportingInterval),
    },
  })
}

export function updateBackendDevice(deviceId, { name, deviceType, zone, reportingInterval }) {
  const payload = {}
  if (name !== undefined) payload.name = name.trim()
  if (deviceType !== undefined) payload.device_type = deviceType
  if (zone !== undefined) payload.location = zone.trim()
  if (reportingInterval !== undefined) payload.reporting_interval = Number(reportingInterval)

  return apiRequest(`/devices/${encodeURIComponent(deviceId)}`, {
    method: 'PATCH',
    body: payload,
  })
}

export function deleteBackendDevice(deviceId) {
  return apiRequest(`/devices/${encodeURIComponent(deviceId)}`, {
    method: 'DELETE',
  })
}

/*
  Executes device deletion while blocking duplicate submissions and returning
  structured error feedback so confirmation modals stay open on failure.
*/
export async function executeConfirmRemove({ deviceId, onConfirm, inFlightRef }) {
  if (inFlightRef?.current) {
    return { ok: false, skipped: true }
  }
  if (inFlightRef) inFlightRef.current = true
  try {
    const result = await onConfirm(deviceId)
    if (result && result.ok === false) {
      return {
        ok: false,
        error: result.error || 'Could not remove device. Please try again.',
      }
    }
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Could not remove device. Please try again.',
    }
  } finally {
    if (inFlightRef) inFlightRef.current = false
  }
}
