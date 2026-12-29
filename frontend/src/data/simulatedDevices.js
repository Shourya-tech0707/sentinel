/*
  Configuration for SENTINEL's 6-second Bento Grid IoT introduction.
  Adjust timings, labels, or simulated device events right here.
*/

export const INTRO_STORAGE_KEY = 'sentinel_intro_completed'

/*
  Coordinated 6-second timeline (multiple activities run in parallel):
    0.0s – 1.0s : Branding and all 3 Bento Grid panels reveal
    1.0s – 2.5s : Devices connect together and monitoring signals begin
    2.5s – 4.0s : Startup, normal, shutdown, and abnormal events run together
    4.0s – 5.0s : Suspicious device highlighted + mobile SENTINEL alert slides in
    5.0s – 6.0s : Enter SENTINEL button smoothly revealed
*/
export const INTRO_TIMELINE = {
  totalDurationMs: 6000,
  exitTransitionMs: 380,
  connectStartMs: 1000,
  pulsesStartMs: 1550,
  eventsStartMs: 2500,
  highlightStartMs: 4000,
  notificationAtMs: 4000,
  enterButtonAtMs: 5000,
}

export const SENTINEL_NOTIFICATION = {
  sender: 'SENTINEL',
  time: 'now',
  title: 'Security alert',
  message: 'Unusual activity detected from your temperature sensor.',
  risk: 'Medium',
}

export const STATUS_META = {
  idle: {
    label: 'Standby',
    color: 'var(--color-primary)',
    softBg: 'rgba(0, 102, 255, 0.1)',
    border: 'rgba(0, 102, 255, 0.25)',
  },
  startup: {
    label: 'Starting Up',
    color: 'var(--status-startup)',
    softBg: 'rgba(0, 102, 255, 0.12)',
    border: 'rgba(0, 102, 255, 0.34)',
  },
  normal: {
    label: 'Normal',
    color: 'var(--status-normal)',
    softBg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.34)',
  },
  warning: {
    label: 'Abnormal',
    color: 'var(--status-warning)',
    softBg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.4)',
  },
  offline: {
    label: 'Shutting Down',
    color: 'var(--status-offline)',
    softBg: 'rgba(100, 116, 139, 0.14)',
    border: 'rgba(100, 116, 139, 0.36)',
  },
  alert: {
    label: 'Alert',
    color: 'var(--status-alert)',
    softBg: 'rgba(239, 68, 68, 0.13)',
    border: 'rgba(239, 68, 68, 0.4)',
  },
}

/*
  Device coordinates live inside a 1000 x 620 isometric stage centered
  around the SENTINEL hub at (500, 305).
  Each SVG path starts at the DEVICE and ends at the HUB so forward
  pulse animations travel toward SENTINEL.
*/
export const HUB_POSITION = { x: 500, y: 305 }

export const SIMULATED_DEVICES = [
  {
    id: 'smart-camera',
    name: 'Smart Camera',
    category: 'Perimeter Surveillance',
    zone: 'North Entrance',
    mockId: 'CAM-01',
    revealAtMs: 1000,
    position: { x: 185, y: 158 },
    path: 'M 185 158 L 240 158 L 352 270 L 432 270',
    activeStatus: 'normal',
    eventStatus: 'startup',
    eventAtMs: 2500,
    eventSummary: {
      connecting: 'Establishing encrypted video telemetry link.',
      normal: 'Streaming healthy heartbeat packets to hub.',
      event: 'Powering up and re-establishing encrypted stream.',
    },
    description:
      'Monitors entryways with encrypted motion metadata while checking for tampering or unexpected disconnects.',
  },
  {
    id: 'smart-lock',
    name: 'Smart Lock',
    category: 'Access Control',
    zone: 'Main Lobby Door',
    mockId: 'LCK-04',
    revealAtMs: 1120,
    position: { x: 815, y: 158 },
    path: 'M 815 158 L 760 158 L 648 270 L 568 270',
    activeStatus: 'normal',
    eventStatus: 'normal',
    eventAtMs: 2600,
    eventSummary: {
      connecting: 'Synchronizing access control keys with hub.',
      normal: 'Door secured — operating normally.',
      event: 'Operating normally — verified keypad access logged.',
    },
    description:
      'Tracks lock state, PIN attempts, and biometric confirmations to verify authorized entry.',
  },
  {
    id: 'industrial-sensor',
    name: 'Industrial Sensor',
    category: 'Edge Machinery Node',
    zone: 'Bay B Controller',
    mockId: 'IND-12',
    revealAtMs: 1240,
    position: { x: 162, y: 372 },
    path: 'M 162 372 L 290 372 L 336 326 L 420 326',
    activeStatus: 'normal',
    eventStatus: 'alert',
    eventAtMs: 2950,
    eventSummary: {
      connecting: 'Registering industrial telemetry gateway.',
      normal: 'Operational parameters within safe thresholds.',
      event: 'Unrecognized access command flagged on gateway port.',
    },
    description:
      'Safeguards factory equipment by watching command traffic for unauthorized access or intrusion patterns.',
  },
  {
    id: 'temperature-sensor',
    name: 'Temperature Sensor',
    category: 'Environmental Telemetry',
    zone: 'Server Room A',
    mockId: 'TMP-07',
    revealAtMs: 1360,
    position: { x: 838, y: 372 },
    path: 'M 838 372 L 710 372 L 664 326 L 580 326',
    activeStatus: 'normal',
    eventStatus: 'warning',
    eventAtMs: 2700,
    eventSummary: {
      connecting: 'Joining environmental monitoring mesh.',
      normal: 'Reporting stable ambient readings every 30s.',
      event: 'Abnormal reporting spike detected (4.6x baseline).',
    },
    description:
      'Continuously reports ambient thermal data so SENTINEL can flag abnormal spikes or noisy bursts early.',
  },
  {
    id: 'energy-meter',
    name: 'Smart Energy Meter',
    category: 'Power Monitoring',
    zone: 'Utility Panel C',
    mockId: 'PWR-03',
    revealAtMs: 1480,
    position: { x: 500, y: 522 },
    path: 'M 500 522 L 500 368',
    activeStatus: 'normal',
    eventStatus: 'offline',
    eventAtMs: 2820,
    eventSummary: {
      connecting: 'Calibrating power draw telemetry channel.',
      normal: 'Balanced load — voltage and frequency nominal.',
      event: 'Shutting down — heartbeat dropped.',
    },
    description:
      'Monitors electrical load and alerts operators promptly when a utility node powers down unexpectedly.',
  },
]

/*
  Devices highlighted with animated waveforms inside Panel 2
  (Intelligent Monitoring).
*/
export const MONITOR_ROWS = [
  {
    deviceId: 'smart-camera',
    label: 'Smart Camera',
    activity: {
      idle: 'Awaiting link',
      connecting: 'Handshaking...',
      startup: 'Starting up (boot sequence)',
    },
    reading: {
      idle: '—',
      connecting: 'SYNC',
      startup: 'BOOT',
    },
    wavePath: 'M 0 18 L 16 18 L 26 15 L 36 16 L 46 11 L 58 12 L 72 8 L 88 9 L 100 6',
  },
  {
    deviceId: 'smart-lock',
    label: 'Smart Lock',
    activity: {
      idle: 'Awaiting link',
      connecting: 'Key exchange...',
      normal: 'Operating normally',
    },
    reading: {
      idle: '—',
      connecting: 'SYNC',
      normal: 'OK',
    },
    wavePath: 'M 0 12 Q 12 6, 25 12 T 50 12 T 75 12 T 100 12',
  },
  {
    deviceId: 'energy-meter',
    label: 'Smart Energy Meter',
    activity: {
      idle: 'Awaiting link',
      connecting: 'Calibrating...',
      offline: 'Shutting down (no heartbeat)',
    },
    reading: {
      idle: '—',
      connecting: 'SYNC',
      offline: '0.0W',
    },
    wavePath: 'M 0 8 L 18 10 L 30 7 L 42 13 L 54 17 L 70 19 L 100 19',
  },
  {
    deviceId: 'temperature-sensor',
    label: 'Temperature Sensor',
    activity: {
      idle: 'Awaiting link',
      connecting: 'Joining mesh...',
      warning: 'Abnormal reporting spike',
    },
    reading: {
      idle: '—',
      connecting: 'SYNC',
      warning: '4.6x',
    },
    wavePath: 'M 0 15 L 14 14 L 22 16 L 30 3 L 38 19 L 47 2 L 56 17 L 66 5 L 78 14 L 88 9 L 100 12',
  },
]

/* ========================================================================== */
/* Milestone 07: Interactive IoT Devices Page — Simulation Model & Metadata   */
/* ========================================================================== */

export const OPERATIONAL_META = {
  online: {
    label: 'Online',
    color: '#10B981',
    softBg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.34)',
  },
  offline: {
    label: 'Offline',
    color: '#64748B',
    softBg: 'rgba(100, 116, 139, 0.14)',
    border: 'rgba(100, 116, 139, 0.36)',
  },
  starting: {
    label: 'Starting',
    color: '#0066FF',
    softBg: 'rgba(0, 102, 255, 0.12)',
    border: 'rgba(0, 102, 255, 0.34)',
  },
  shutting_down: {
    label: 'Shutting Down',
    color: '#64748B',
    softBg: 'rgba(100, 116, 139, 0.14)',
    border: 'rgba(100, 116, 139, 0.36)',
  },
  restarting: {
    label: 'Restarting',
    color: '#00A8E8',
    softBg: 'rgba(0, 168, 232, 0.13)',
    border: 'rgba(0, 168, 232, 0.36)',
  },
}

export const HEALTH_META = {
  healthy: {
    label: 'Healthy',
    color: '#10B981',
    softBg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.32)',
  },
  warning: {
    label: 'Warning',
    color: '#F59E0B',
    softBg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.4)',
  },
  fault: {
    label: 'Fault',
    color: '#EF4444',
    softBg: 'rgba(239, 68, 68, 0.12)',
    border: 'rgba(239, 68, 68, 0.38)',
  },
  unknown: {
    label: 'Awaiting data',
    color: '#64748B',
    softBg: 'rgba(100, 116, 139, 0.12)',
    border: 'rgba(100, 116, 139, 0.32)',
  },
}

export const RISK_META = {
  low: {
    label: 'Low Risk',
    shortLabel: 'Low',
    color: '#10B981',
    softBg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.32)',
  },
  medium: {
    label: 'Medium Risk',
    shortLabel: 'Medium',
    color: '#F59E0B',
    softBg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.4)',
  },
  high: {
    label: 'High Risk',
    shortLabel: 'High',
    color: '#EF4444',
    softBg: 'rgba(239, 68, 68, 0.13)',
    border: 'rgba(239, 68, 68, 0.4)',
  },
  unknown: {
    label: 'Not assessed',
    shortLabel: 'Pending',
    color: '#64748B',
    softBg: 'rgba(100, 116, 139, 0.12)',
    border: 'rgba(100, 116, 139, 0.32)',
  },
}

export const DEVICE_TYPE_OPTIONS = [
  'All',
  'Surveillance',
  'Access Control',
  'Environmental',
  'Energy',
  'Industrial',
]

export const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'online', label: 'Online' },
  { value: 'warnings', label: 'With Warnings' },
  { value: 'offline', label: 'Offline' },
  { value: 'isolated', label: 'Isolated' },
  { value: 'transitioning', label: 'Transitioning' },
]

export const ISOLATION_META = {
  isolated: {
    label: 'Isolated',
    color: '#8B5CF6',
    softBg: 'rgba(139, 92, 246, 0.14)',
    border: 'rgba(139, 92, 246, 0.4)',
  },
  connected: {
    label: 'Connected',
    color: '#0066FF',
    softBg: 'rgba(0, 102, 255, 0.1)',
    border: 'rgba(0, 102, 255, 0.25)',
  },
}

/*
  Templates used when registering new simulated IoT devices in
  Milestone 10 Device Management. Maps each supported device type
  to its existing isometric SVG artwork and default telemetry shape.
*/
export const REGISTERED_DEVICE_TYPES = [
  {
    value: 'Smart Camera',
    category: 'Surveillance',
    artworkId: 'smart-camera',
    normalReadings: [
      { key: 'fps', label: 'Frame Rate', value: '30 fps', abnormal: false },
      { key: 'bandwidth', label: 'Bitrate', value: '2.2 Mbps', abnormal: false },
      { key: 'motion', label: 'Motion Events', value: '1 / hr', abnormal: false },
    ],
    offlineReadings: [
      { key: 'fps', label: 'Frame Rate', value: '0 fps', abnormal: false },
      { key: 'bandwidth', label: 'Bitrate', value: '0 Mbps', abnormal: false },
      { key: 'motion', label: 'Motion Events', value: 'Offline', abnormal: false },
    ],
    abnormalReadings: [
      { key: 'fps', label: 'Frame Rate', value: '58 fps', abnormal: true },
      { key: 'bandwidth', label: 'Bitrate', value: '9.4 Mbps', abnormal: true },
      { key: 'motion', label: 'Motion Events', value: '39 / hr', abnormal: true },
    ],
  },
  {
    value: 'Smart Lock',
    category: 'Access Control',
    artworkId: 'smart-lock',
    normalReadings: [
      { key: 'state', label: 'Bolt State', value: 'Locked', abnormal: false },
      { key: 'battery', label: 'Battery', value: '94%', abnormal: false },
      { key: 'attempts', label: 'Failed PINs', value: '0 / hr', abnormal: false },
    ],
    offlineReadings: [
      { key: 'state', label: 'Bolt State', value: 'Unknown', abnormal: false },
      { key: 'battery', label: 'Battery', value: '—', abnormal: false },
      { key: 'attempts', label: 'Failed PINs', value: 'Offline', abnormal: false },
    ],
    abnormalReadings: [
      { key: 'state', label: 'Bolt State', value: 'Locked', abnormal: false },
      { key: 'battery', label: 'Battery', value: '91%', abnormal: false },
      { key: 'attempts', label: 'Failed PINs', value: '15 / hr', abnormal: true },
    ],
  },
  {
    value: 'Temperature Sensor',
    category: 'Environmental',
    artworkId: 'temperature-sensor',
    normalReadings: [
      { key: 'temp', label: 'Temperature', value: '22.4 °C', abnormal: false },
      { key: 'humidity', label: 'Humidity', value: '44%', abnormal: false },
      { key: 'freq', label: 'Report Rate', value: '20 / min', abnormal: false },
    ],
    offlineReadings: [
      { key: 'temp', label: 'Temperature', value: '—', abnormal: false },
      { key: 'humidity', label: 'Humidity', value: '—', abnormal: false },
      { key: 'freq', label: 'Report Rate', value: '0 / min', abnormal: false },
    ],
    abnormalReadings: [
      { key: 'temp', label: 'Temperature', value: '32.2 °C', abnormal: true },
      { key: 'humidity', label: 'Humidity', value: '51%', abnormal: false },
      { key: 'freq', label: 'Report Rate', value: '112 / min', abnormal: true },
    ],
  },
  {
    value: 'Smart Energy Meter',
    category: 'Energy',
    artworkId: 'energy-meter',
    normalReadings: [
      { key: 'power', label: 'Power Draw', value: '3.8 kW', abnormal: false },
      { key: 'voltage', label: 'Voltage', value: '230 V', abnormal: false },
      { key: 'load', label: 'Load Factor', value: '58%', abnormal: false },
    ],
    offlineReadings: [
      { key: 'power', label: 'Power Draw', value: '0.0 kW', abnormal: false },
      { key: 'voltage', label: 'Voltage', value: '0 V', abnormal: false },
      { key: 'load', label: 'Load Factor', value: 'Offline', abnormal: false },
    ],
    abnormalReadings: [
      { key: 'power', label: 'Power Draw', value: '12.1 kW', abnormal: true },
      { key: 'voltage', label: 'Voltage', value: '252 V', abnormal: true },
      { key: 'load', label: 'Load Factor', value: '96%', abnormal: true },
    ],
  },
  {
    value: 'Industrial Sensor',
    category: 'Industrial',
    artworkId: 'industrial-sensor',
    normalReadings: [
      { key: 'vib', label: 'Vibration', value: '1.6 mm/s', abnormal: false },
      { key: 'auth', label: 'Auth Failures', value: '0 events', abnormal: false },
      { key: 'req', label: 'Port Requests', value: '22 / min', abnormal: false },
    ],
    offlineReadings: [
      { key: 'vib', label: 'Vibration', value: '0.0 mm/s', abnormal: false },
      { key: 'auth', label: 'Auth Failures', value: 'Offline', abnormal: false },
      { key: 'req', label: 'Port Requests', value: '0 / min', abnormal: false },
    ],
    abnormalReadings: [
      { key: 'vib', label: 'Vibration', value: '6.4 mm/s', abnormal: true },
      { key: 'auth', label: 'Auth Failures', value: '11 events', abnormal: true },
      { key: 'req', label: 'Port Requests', value: '184 / min', abnormal: true },
    ],
  },
]

export function getDeviceTypeTemplate(deviceType) {
  return (
    REGISTERED_DEVICE_TYPES.find((t) => t.value === deviceType) ||
    REGISTERED_DEVICE_TYPES.find((t) => t.category === deviceType) ||
    REGISTERED_DEVICE_TYPES[2]
  )
}

export function getDeviceArtworkId(device) {
  if (device.artworkId) return device.artworkId
  const known = ['smart-camera', 'smart-lock', 'temperature-sensor', 'energy-meter', 'industrial-sensor']
  if (known.includes(device.id)) return device.id
  return getDeviceTypeTemplate(device.deviceType || device.type).artworkId
}

export const INITIAL_DEVICE_STATES = [
  {
    id: 'smart-camera',
    code: 'CAM-01',
    name: 'Smart Camera',
    type: 'Surveillance',
    zone: 'North Entrance',
    description:
      'Monitors exterior entryways with simulated motion metadata and stream heartbeat tracking.',
    operationalStatus: 'online',
    health: 'healthy',
    securityRisk: 'low',
    readings: [
      { key: 'fps', label: 'Frame Rate', value: '30 fps', abnormal: false },
      { key: 'bandwidth', label: 'Bitrate', value: '2.4 Mbps', abnormal: false },
      { key: 'motion', label: 'Motion Events', value: '3 / hr', abnormal: false },
    ],
    normalReadings: [
      { key: 'fps', label: 'Frame Rate', value: '30 fps', abnormal: false },
      { key: 'bandwidth', label: 'Bitrate', value: '2.4 Mbps', abnormal: false },
      { key: 'motion', label: 'Motion Events', value: '3 / hr', abnormal: false },
    ],
    offlineReadings: [
      { key: 'fps', label: 'Frame Rate', value: '0 fps', abnormal: false },
      { key: 'bandwidth', label: 'Bitrate', value: '0 Mbps', abnormal: false },
      { key: 'motion', label: 'Motion Events', value: 'Paused', abnormal: false },
    ],
    abnormalReadings: [
      { key: 'fps', label: 'Frame Rate', value: '58 fps', abnormal: true },
      { key: 'bandwidth', label: 'Bitrate', value: '9.8 Mbps', abnormal: true },
      { key: 'motion', label: 'Motion Events', value: '42 / hr', abnormal: true },
    ],
    activity: [34, 38, 36, 40, 37, 42, 39, 41, 38, 43, 40, 39, 41, 38],
    events: [
      {
        id: 'cam-init-1',
        time: '2m ago',
        title: 'Heartbeat verified',
        detail: 'Simulated encrypted stream running normally.',
        tone: 'normal',
      },
    ],
  },
  {
    id: 'smart-lock',
    code: 'LCK-04',
    name: 'Smart Lock',
    type: 'Access Control',
    zone: 'Main Lobby Door',
    description:
      'Manages entry access via simulated PIN and biometric verification events.',
    operationalStatus: 'online',
    health: 'healthy',
    securityRisk: 'low',
    readings: [
      { key: 'state', label: 'Bolt State', value: 'Locked', abnormal: false },
      { key: 'battery', label: 'Battery', value: '88%', abnormal: false },
      { key: 'attempts', label: 'Failed PINs', value: '0 / hr', abnormal: false },
    ],
    normalReadings: [
      { key: 'state', label: 'Bolt State', value: 'Locked', abnormal: false },
      { key: 'battery', label: 'Battery', value: '88%', abnormal: false },
      { key: 'attempts', label: 'Failed PINs', value: '0 / hr', abnormal: false },
    ],
    offlineReadings: [
      { key: 'state', label: 'Bolt State', value: 'Unknown', abnormal: false },
      { key: 'battery', label: 'Battery', value: '—', abnormal: false },
      { key: 'attempts', label: 'Failed PINs', value: 'Paused', abnormal: false },
    ],
    abnormalReadings: [
      { key: 'state', label: 'Bolt State', value: 'Locked', abnormal: false },
      { key: 'battery', label: 'Battery', value: '86%', abnormal: false },
      { key: 'attempts', label: 'Failed PINs', value: '17 / hr', abnormal: true },
    ],
    activity: [18, 22, 20, 24, 19, 21, 20, 25, 22, 20, 23, 21, 19, 22],
    events: [
      {
        id: 'lck-init-1',
        time: '4m ago',
        title: 'Access verified',
        detail: 'Simulated authorized entry logged and relocked.',
        tone: 'normal',
      },
    ],
  },
  {
    id: 'temperature-sensor',
    code: 'TMP-07',
    name: 'Temperature Sensor',
    type: 'Environmental',
    zone: 'Server Room A',
    description:
      'Reports simulated ambient thermal telemetry to detect environmental spikes or noisy packet bursts.',
    operationalStatus: 'online',
    health: 'warning',
    securityRisk: 'medium',
    readings: [
      { key: 'temp', label: 'Temperature', value: '29.4 °C', abnormal: true },
      { key: 'humidity', label: 'Humidity', value: '48%', abnormal: false },
      { key: 'freq', label: 'Report Rate', value: '94 / min', abnormal: true },
    ],
    normalReadings: [
      { key: 'temp', label: 'Temperature', value: '22.1 °C', abnormal: false },
      { key: 'humidity', label: 'Humidity', value: '45%', abnormal: false },
      { key: 'freq', label: 'Report Rate', value: '20 / min', abnormal: false },
    ],
    offlineReadings: [
      { key: 'temp', label: 'Temperature', value: '—', abnormal: false },
      { key: 'humidity', label: 'Humidity', value: '—', abnormal: false },
      { key: 'freq', label: 'Report Rate', value: '0 / min', abnormal: false },
    ],
    abnormalReadings: [
      { key: 'temp', label: 'Temperature', value: '31.8 °C', abnormal: true },
      { key: 'humidity', label: 'Humidity', value: '52%', abnormal: false },
      { key: 'freq', label: 'Report Rate', value: '118 / min', abnormal: true },
    ],
    activity: [26, 28, 30, 32, 29, 48, 66, 79, 72, 86, 82, 74, 88, 84],
    events: [
      {
        id: 'tmp-init-1',
        time: '1m ago',
        title: 'Unusual reporting frequency',
        detail: 'Simulated report rate climbed to 4.6× normal baseline.',
        tone: 'warning',
      },
    ],
  },
  {
    id: 'energy-meter',
    code: 'PWR-03',
    name: 'Smart Energy Meter',
    type: 'Energy',
    zone: 'Utility Panel C',
    description:
      'Tracks simulated power draw and voltage stability to spot silent outages or irregular load swings.',
    operationalStatus: 'offline',
    health: 'healthy',
    securityRisk: 'low',
    readings: [
      { key: 'power', label: 'Power Draw', value: '0.0 kW', abnormal: false },
      { key: 'voltage', label: 'Voltage', value: '0 V', abnormal: false },
      { key: 'load', label: 'Load Factor', value: 'Offline', abnormal: false },
    ],
    normalReadings: [
      { key: 'power', label: 'Power Draw', value: '4.2 kW', abnormal: false },
      { key: 'voltage', label: 'Voltage', value: '230 V', abnormal: false },
      { key: 'load', label: 'Load Factor', value: '64%', abnormal: false },
    ],
    offlineReadings: [
      { key: 'power', label: 'Power Draw', value: '0.0 kW', abnormal: false },
      { key: 'voltage', label: 'Voltage', value: '0 V', abnormal: false },
      { key: 'load', label: 'Load Factor', value: 'Offline', abnormal: false },
    ],
    abnormalReadings: [
      { key: 'power', label: 'Power Draw', value: '11.9 kW', abnormal: true },
      { key: 'voltage', label: 'Voltage', value: '254 V', abnormal: true },
      { key: 'load', label: 'Load Factor', value: '98%', abnormal: true },
    ],
    activity: [42, 40, 38, 30, 18, 8, 4, 4, 4, 4, 4, 4, 4, 4],
    events: [
      {
        id: 'pwr-init-1',
        time: '5m ago',
        title: 'Device offline',
        detail: 'Simulated shutdown completed — awaiting startup command.',
        tone: 'offline',
      },
    ],
  },
  {
    id: 'industrial-sensor',
    code: 'IND-12',
    name: 'Industrial Sensor',
    type: 'Industrial',
    zone: 'Bay B Controller',
    description:
      'Monitors simulated factory machinery status and flags unrecognized control-port access attempts.',
    operationalStatus: 'online',
    health: 'warning',
    securityRisk: 'high',
    readings: [
      { key: 'vib', label: 'Vibration', value: '3.1 mm/s', abnormal: false },
      { key: 'auth', label: 'Auth Failures', value: '9 events', abnormal: true },
      { key: 'req', label: 'Port Requests', value: '142 / min', abnormal: true },
    ],
    normalReadings: [
      { key: 'vib', label: 'Vibration', value: '1.8 mm/s', abnormal: false },
      { key: 'auth', label: 'Auth Failures', value: '0 events', abnormal: false },
      { key: 'req', label: 'Port Requests', value: '24 / min', abnormal: false },
    ],
    offlineReadings: [
      { key: 'vib', label: 'Vibration', value: '0.0 mm/s', abnormal: false },
      { key: 'auth', label: 'Auth Failures', value: 'Paused', abnormal: false },
      { key: 'req', label: 'Port Requests', value: '0 / min', abnormal: false },
    ],
    abnormalReadings: [
      { key: 'vib', label: 'Vibration', value: '6.8 mm/s', abnormal: true },
      { key: 'auth', label: 'Auth Failures', value: '14 events', abnormal: true },
      { key: 'req', label: 'Port Requests', value: '198 / min', abnormal: true },
    ],
    activity: [35, 39, 44, 42, 61, 78, 92, 68, 88, 95, 74, 89, 91, 86],
    events: [
      {
        id: 'ind-init-1',
        time: '1m ago',
        title: 'Unauthorized access flagged',
        detail: 'Simulated authentication failures detected on control port.',
        tone: 'alert',
      },
    ],
  },
]

export const INITIAL_EVENT_LOG = [
  {
    id: 'log-1',
    deviceId: 'industrial-sensor',
    deviceName: 'Industrial Sensor',
    time: '1m ago',
    title: 'Unauthorized access flagged',
    detail: 'Simulated authentication failure on Bay B controller.',
    tone: 'alert',
  },
  {
    id: 'log-2',
    deviceId: 'temperature-sensor',
    deviceName: 'Temperature Sensor',
    time: '1m ago',
    title: 'Unusual reporting frequency',
    detail: 'Simulated packet rate exceeded baseline in Server Room A.',
    tone: 'warning',
  },
  {
    id: 'log-3',
    deviceId: 'energy-meter',
    deviceName: 'Smart Energy Meter',
    time: '5m ago',
    title: 'Device offline',
    detail: 'Smart Energy Meter is currently shut down (simulated).',
    tone: 'offline',
  },
]
