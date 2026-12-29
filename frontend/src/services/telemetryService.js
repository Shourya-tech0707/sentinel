/*
  Backend telemetry, AI anomaly detection, and health helpers for Milestone B11.
  - Uses exact simulator / backend telemetry field names and units.
  - Never converts ML anomaly scores into fake percentages.
  - Never treats unavailable/null AI detection results as normal.
*/

import { apiRequest } from './apiClient.js'

export const DEVICE_READING_SPECS = {
  'Smart Camera': [
    { key: 'data_transfer_kb', label: 'Data Transfer', unit: 'KB', digits: 1 },
    { key: 'cpu_usage_percent', label: 'CPU Usage', unit: '%', digits: 1 },
    { key: 'temperature_c', label: 'Temperature', unit: '°C', digits: 1 },
    { key: 'motion_detected', label: 'Motion Detection', type: 'boolean' },
  ],
  'Smart Lock': [
    { key: 'battery_percent', label: 'Battery', unit: '%', digits: 1 },
    { key: 'lock_state', label: 'Lock State', type: 'text' },
    { key: 'successful_access_count', label: 'Successful Access', unit: '', digits: 0 },
    { key: 'failed_access_count', label: 'Failed Attempts', unit: '', digits: 0 },
  ],
  'Temperature Sensor': [
    { key: 'temperature_c', label: 'Temperature', unit: '°C', digits: 1 },
    { key: 'humidity_percent', label: 'Humidity', unit: '%', digits: 1 },
    { key: 'battery_percent', label: 'Battery', unit: '%', digits: 1 },
  ],
  'Smart Energy Meter': [
    { key: 'voltage_v', label: 'Voltage', unit: 'V', digits: 1 },
    { key: 'current_a', label: 'Current', unit: 'A', digits: 2 },
    { key: 'power_w', label: 'Power Consumption', unit: 'W', digits: 1 },
    { key: 'energy_kwh', label: 'Energy Usage', unit: 'kWh', digits: 4 },
  ],
  'Industrial Sensor': [
    { key: 'vibration_mm_s', label: 'Vibration', unit: 'mm/s', digits: 2 },
    { key: 'temperature_c', label: 'Operating Temp', unit: '°C', digits: 1 },
    { key: 'operating_load_percent', label: 'Operating Load', unit: '%', digits: 1 },
  ],
}

export function formatReadingValue(spec, rawValue) {
  if (rawValue === undefined || rawValue === null) return '—'
  if (spec?.type === 'boolean') {
    return rawValue ? 'Detected' : 'Clear'
  }
  if (spec?.type === 'text') {
    const str = String(rawValue)
    return str.charAt(0).toUpperCase() + str.slice(1)
  }
  const num = Number(rawValue)
  if (!Number.isFinite(num)) return String(rawValue)
  const digits = typeof spec?.digits === 'number' ? spec.digits : 2
  const formatted = digits === 0 ? Math.round(num).toString() : num.toFixed(digits)
  return spec?.unit ? `${formatted} ${spec.unit}` : formatted
}

export function formatDeviceReadings(deviceType, readings) {
  if (!readings || typeof readings !== 'object') return []
  const specs = DEVICE_READING_SPECS[deviceType]
  if (specs) {
    return specs
      .filter((spec) => spec.key in readings)
      .map((spec) => ({
        key: spec.key,
        label: spec.label,
        value: formatReadingValue(spec, readings[spec.key]),
        raw: readings[spec.key],
      }))
  }
  return Object.entries(readings).map(([key, value]) => ({
    key,
    label: key.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()),
    value: typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value ?? '—'),
    raw: value,
  }))
}

export const DETECTION_METHOD_LABELS = {
  'ml+rule': 'ML + Rules',
  ml: 'ML Model',
  rule: 'Safety Rules',
  none: 'Normal baseline',
  unavailable: 'Unavailable',
}

/*
  Maps a backend TelemetryDetection object into honest, plain-English UI state.
  Unavailable / null predictions are NEVER classified as normal.
*/
export function formatDetectionMeta(detection) {
  if (!detection || detection.anomaly_detected === null || detection.anomaly_detected === undefined || detection.detection_method === 'unavailable') {
    return {
      statusKey: 'unavailable',
      label: 'Analysis unavailable',
      color: '#64748B',
      softBg: 'rgba(100, 116, 139, 0.14)',
      border: 'rgba(100, 116, 139, 0.34)',
      methodLabel: DETECTION_METHOD_LABELS.unavailable,
      explanation:
        detection?.explanation ||
        'Anomaly analysis could not be completed for this reading.',
      triggeredRulesLabel: null,
      anomalyScore: null,
      modelVersion: detection?.model_version || null,
      evaluatedAt: detection?.evaluated_at || null,
    }
  }

  const isUnusual = detection.anomaly_detected === true
  const methodKey = detection.detection_method || 'unavailable'
  const methodLabel =
    DETECTION_METHOD_LABELS[methodKey] || methodKey.replace(/_/g, ' ')

  let triggeredRulesLabel = null
  if (detection.rule_anomaly === true) {
    triggeredRulesLabel = 'One or more safety threshold checks triggered.'
  } else if (detection.rule_anomaly === false && detection.ml_anomaly === true) {
    triggeredRulesLabel = 'No safety threshold crossed (ML pattern deviation only).'
  } else if (detection.rule_anomaly === false) {
    triggeredRulesLabel = 'No safety threshold rules triggered.'
  }

  return {
    statusKey: isUnusual ? 'unusual' : 'normal',
    label: isUnusual ? 'Unusual' : 'Normal',
    color: isUnusual ? '#D97706' : '#059669',
    softBg: isUnusual ? 'rgba(245, 158, 11, 0.14)' : 'rgba(16, 185, 129, 0.12)',
    border: isUnusual ? 'rgba(245, 158, 11, 0.4)' : 'rgba(16, 185, 129, 0.32)',
    methodLabel,
    explanation:
      detection.explanation ||
      (isUnusual
        ? 'This reading differed from expected baseline patterns.'
        : 'Reading appears within expected baseline patterns.'),
    triggeredRulesLabel,
    anomalyScore:
      typeof detection.anomaly_score === 'number' && Number.isFinite(detection.anomaly_score)
        ? detection.anomaly_score
        : null,
    modelVersion: detection.model_version || null,
    evaluatedAt: detection.evaluated_at || null,
  }
}

/*
  Derives honest monitoring availability status from backend /health and
  /telemetry/summary without conflating unavailable monitoring with healthy state.
*/
export function deriveMonitoringState({
  backendError = false,
  health = null,
  telemetrySummary = null,
  loading = false,
}) {
  if (backendError) {
    return {
      key: 'backend_unavailable',
      label: 'Backend unavailable',
      detail: 'Unable to reach the SENTINEL API right now.',
      color: '#DC2626',
      softBg: 'rgba(239, 68, 68, 0.12)',
      border: 'rgba(239, 68, 68, 0.34)',
      isHealthy: false,
    }
  }
  if (!health && loading) {
    return {
      key: 'checking',
      label: 'Checking monitoring…',
      detail: 'Connecting to backend health status.',
      color: '#0066FF',
      softBg: 'rgba(0, 102, 255, 0.1)',
      border: 'rgba(0, 102, 255, 0.28)',
      isHealthy: false,
    }
  }
  const mqtt = health?.mqtt || 'disabled'
  if (mqtt === 'disabled') {
    return {
      key: 'mqtt_disabled',
      label: 'MQTT disabled',
      detail:
        'Live telemetry ingestion is turned off on the backend. Start FastAPI with SENTINEL_MQTT_ENABLED=true to receive device data.',
      color: '#64748B',
      softBg: 'rgba(100, 116, 139, 0.14)',
      border: 'rgba(100, 116, 139, 0.34)',
      isHealthy: false,
    }
  }
  if (mqtt === 'error') {
    return {
      key: 'mqtt_error',
      label: 'MQTT authentication error',
      detail: 'The backend could not authenticate with the local MQTT broker.',
      color: '#DC2626',
      softBg: 'rgba(239, 68, 68, 0.12)',
      border: 'rgba(239, 68, 68, 0.34)',
      isHealthy: false,
    }
  }
  if (mqtt === 'connecting') {
    return {
      key: 'mqtt_connecting',
      label: 'MQTT connecting',
      detail: 'Subscribing to local telemetry topics…',
      color: '#0066FF',
      softBg: 'rgba(0, 102, 255, 0.1)',
      border: 'rgba(0, 102, 255, 0.28)',
      isHealthy: false,
    }
  }
  if (mqtt === 'disconnected') {
    return {
      key: 'mqtt_disconnected',
      label: 'MQTT disconnected',
      detail: 'Waiting for the local Mosquitto broker to become reachable. Backend retries automatically.',
      color: '#D97706',
      softBg: 'rgba(245, 158, 11, 0.14)',
      border: 'rgba(245, 158, 11, 0.38)',
      isHealthy: false,
    }
  }
  if ((telemetrySummary?.total_telemetry_records ?? 0) === 0) {
    return {
      key: 'waiting_telemetry',
      label: 'Waiting for telemetry',
      detail: 'MQTT broker is connected. Waiting for the first mapped device reading.',
      color: '#0066FF',
      softBg: 'rgba(0, 102, 255, 0.1)',
      border: 'rgba(0, 102, 255, 0.28)',
      isHealthy: false,
    }
  }
  return {
    key: 'monitoring_active',
    label: 'Monitoring active',
    detail: 'Receiving validated telemetry via local MQTT.',
    color: '#059669',
    softBg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.32)',
    isHealthy: true,
  }
}

export function getHealthStatus({ signal } = {}) {
  return apiRequest('/health', { method: 'GET', signal })
}

export function getAccountTelemetrySummary({ signal } = {}) {
  return apiRequest('/telemetry/summary', { method: 'GET', signal })
}

export function getAccountAnalytics(params = {}, { signal } = {}) {
  const qs = new URLSearchParams()
  if (params.startTime) qs.set('start_time', params.startTime)
  if (params.endTime) qs.set('end_time', params.endTime)
  if (params.deviceId && params.deviceId !== 'all') qs.set('device_id', params.deviceId)
  if (params.deviceType && params.deviceType !== 'all') qs.set('device_type', params.deviceType)
  if (params.location && params.location !== 'all') qs.set('location', params.location)
  if (params.riskLevel && params.riskLevel !== 'all') qs.set('risk_level', params.riskLevel.toLowerCase())
  if (params.buckets) qs.set('buckets', String(params.buckets))
  if (typeof params.tzOffsetMinutes === 'number') {
    qs.set('tz_offset_minutes', String(params.tzOffsetMinutes))
  }
  const suffix = qs.toString()
  return apiRequest(`/telemetry/analytics${suffix ? `?${suffix}` : ''}`, {
    method: 'GET',
    signal,
  })
}

export function getDeviceLatestTelemetry(deviceId, { signal } = {}) {
  return apiRequest(`/devices/${encodeURIComponent(deviceId)}/telemetry/latest`, {
    method: 'GET',
    signal,
  })
}

export function getDeviceTelemetrySummary(deviceId, { signal } = {}) {
  return apiRequest(`/devices/${encodeURIComponent(deviceId)}/telemetry/summary`, {
    method: 'GET',
    signal,
  })
}

export function getDeviceTelemetryHistory(deviceId, { limit = 20, offset = 0 } = {}, { signal } = {}) {
  const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  return apiRequest(`/devices/${encodeURIComponent(deviceId)}/telemetry?${qs.toString()}`, {
    method: 'GET',
    signal,
  })
}
