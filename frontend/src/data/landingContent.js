/*
  Content & configuration for SENTINEL's landing page, AgentRelay network,
  Core Capabilities, and Proposed System Architecture.
  All device telemetry is strictly simulated for hackathon demonstration.
*/

export const NAV_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'About', to: '/about' },
  { label: 'Devices', to: '/devices' },
]

export const NETWORK_STATUS_META = {
  online: {
    label: 'Online',
    color: '#10B981',
    softBg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.34)',
  },
  starting: {
    label: 'Starting',
    color: '#0066FF',
    softBg: 'rgba(0, 102, 255, 0.12)',
    border: 'rgba(0, 102, 255, 0.34)',
  },
  warning: {
    label: 'Warning',
    color: '#F59E0B',
    softBg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.4)',
  },
  offline: {
    label: 'Offline',
    color: '#64748B',
    softBg: 'rgba(100, 116, 139, 0.14)',
    border: 'rgba(100, 116, 139, 0.34)',
  },
  suspicious: {
    label: 'Suspicious activity',
    color: '#EF4444',
    softBg: 'rgba(239, 68, 68, 0.12)',
    border: 'rgba(239, 68, 68, 0.38)',
  },
}

/*
  5 simulated IoT agents connected to the central SENTINEL relay router.
  Coordinates live inside a balanced 960 x 470 SVG relay stage.
*/
export const RELAY_DEVICES = [
  {
    id: 'smart-camera',
    name: 'Smart Camera',
    deviceCode: 'CAM-01',
    category: 'Perimeter Surveillance',
    zone: 'North Entrance',
    status: 'starting',
    securityCondition: 'Handshake initializing',
    lastSeen: '2s ago (simulated)',
    packetRate: '18 req/min',
    monitors:
      'SENTINEL monitors boot sequence integrity, unexpected stream restarts, outbound destination changes, and potential camera tampering signals.',
    summary: 'Currently starting up and establishing an encrypted telemetry channel.',
    position: { x: 145, y: 88 },
    path: 'M 145 88 C 280 88, 330 235, 480 235',
  },
  {
    id: 'smart-lock',
    name: 'Smart Lock',
    deviceCode: 'LCK-04',
    category: 'Access Control',
    zone: 'Main Lobby Door',
    status: 'online',
    securityCondition: 'Protected & verified',
    lastSeen: 'Just now (simulated)',
    packetRate: '6 req/min',
    monitors:
      'SENTINEL monitors lock/unlock events, repeated failed PIN or biometric attempts, credential spoofing indicators, and off-hours access anomalies.',
    summary: 'Operating normally with verified encrypted heartbeats.',
    position: { x: 815, y: 88 },
    path: 'M 815 88 C 680 88, 630 235, 480 235',
  },
  {
    id: 'temperature-sensor',
    name: 'Temperature Sensor',
    deviceCode: 'TMP-07',
    category: 'Environmental Telemetry',
    zone: 'Server Room A',
    status: 'warning',
    securityCondition: 'Medium risk — unusual spike',
    lastSeen: 'Just now (simulated)',
    packetRate: '94 req/min (4.6× baseline)',
    monitors:
      'SENTINEL monitors reporting frequency baselines, abnormal payload spikes, sudden thermal drift patterns, and malformed sensor telemetry packets.',
    summary: 'Sending telemetry far more frequently than its typical simulated baseline.',
    position: { x: 830, y: 318 },
    path: 'M 830 318 C 690 318, 635 235, 480 235',
  },
  {
    id: 'energy-meter',
    name: 'Smart Energy Meter',
    deviceCode: 'PWR-03',
    category: 'Power Monitoring',
    zone: 'Utility Panel C',
    status: 'offline',
    securityCondition: 'Disconnected — review power',
    lastSeen: '4m ago (simulated)',
    packetRate: '0 req/min',
    monitors:
      'SENTINEL monitors heartbeat continuity, sudden power-down events, irregular load signatures, and unexpected firmware reset cycles.',
    summary: 'Simulated shutdown state — no heartbeat received from this utility meter.',
    position: { x: 480, y: 406 },
    path: 'M 480 406 L 480 235',
  },
  {
    id: 'industrial-sensor',
    name: 'Industrial Sensor',
    deviceCode: 'IND-12',
    category: 'Edge Machinery Node',
    zone: 'Bay B Controller',
    status: 'suspicious',
    securityCondition: 'High alert — unauthorized access',
    lastSeen: '1s ago (simulated)',
    packetRate: '142 req/min',
    monitors:
      'SENTINEL monitors unauthorized port requests, command-sequence deviations, lateral network probing, and abnormal control-plane activity.',
    summary: 'Repeated unrecognized access attempts detected in simulated telemetry.',
    position: { x: 130, y: 318 },
    path: 'M 130 318 C 270 318, 325 235, 480 235',
  },
]

export const CORE_CAPABILITIES = [
  {
    id: 'monitor',
    title: 'MONITOR',
    description: 'Observe connected device activity.',
    detail: 'Planned unified telemetry view covering heartbeats, uptime, and status transitions.',
    color: '#0066FF',
  },
  {
    id: 'detect',
    title: 'DETECT',
    description: 'Identify unusual behaviour and suspicious events.',
    detail: 'Planned anomaly scoring models comparing live traffic against device baselines.',
    color: '#00A8E8',
  },
  {
    id: 'alert',
    title: 'ALERT',
    description: 'Generate understandable security notifications.',
    detail: 'Planned human-readable risk summaries instead of raw, cryptic log lines.',
    color: '#8B5CF6',
  },
  {
    id: 'protect',
    title: 'PROTECT',
    description: 'Support investigation and simulated device isolation.',
    detail: 'Planned guided containment workflows to pause suspicious endpoints during review.',
    color: '#10B981',
  },
]

export const ARCHITECTURE_STAGES = [
  {
    id: 'devices',
    title: 'IoT Devices',
    shortLabel: 'Endpoints',
    summary:
      'Smart cameras, locks, sensors, meters, and industrial controllers continuously produce lightweight status and event telemetry.',
  },
  {
    id: 'collection',
    title: 'Data Collection',
    shortLabel: 'Ingestion',
    summary:
      'A centralized gateway gathers device heartbeats, connection states, and request frequencies into a structured stream for inspection.',
  },
  {
    id: 'authentication',
    title: 'Authentication',
    shortLabel: 'Identity',
    summary:
      'Each device is planned to verify its identity using tokens or signed credentials before its messages enter the monitoring pipeline.',
  },
  {
    id: 'ai-detection',
    title: 'AI Anomaly Detection',
    shortLabel: 'Analysis',
    summary:
      'Proposed machine-learning models compare incoming behavior against normal baselines to spot unusual spikes, silence, or probing.',
  },
  {
    id: 'risk-assessment',
    title: 'Risk Assessment',
    shortLabel: 'Scoring',
    summary:
      'Flagged events are assigned a clear severity level (Low, Medium, or High) based on device role, frequency, and anomaly confidence.',
  },
  {
    id: 'security-alerts',
    title: 'Security Alerts',
    shortLabel: 'Response',
    summary:
      'Clear notifications explain what happened and recommend next steps for operator review or simulated device isolation.',
  },
]
