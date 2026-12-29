/*
  Content & configuration for the SENTINEL About page.
  All telemetry examples and pipeline simulations are conceptual / simulated
  unless explicitly marked "Implemented".
*/

export const ABOUT_PROBLEMS = [
  {
    id: 'unauthorized-access',
    title: 'Unauthorized Access',
    summary:
      'Weak credentials or exposed network ports allow unknown actors to attempt entry into connected locks, cameras, or controllers.',
    impact: 'Risk of tampering, data interception, or hijacked control.',
    color: '#EF4444',
  },
  {
    id: 'abnormal-behavior',
    title: 'Abnormal Device Behaviour',
    summary:
      'Compromised or malfunctioning devices often transmit unusually frequent bursts of data or connect at unexpected hours.',
    impact: 'Early anomalies can go unnoticed without baseline monitoring.',
    color: '#F59E0B',
  },
  {
    id: 'device-failures',
    title: 'Device Failures',
    summary:
      'Power drops, firmware crashes, or damaged sensors can silently take critical devices offline when you need them most.',
    impact: 'Gaps in safety, environmental tracking, or facility uptime.',
    color: '#64748B',
  },
  {
    id: 'lack-of-monitoring',
    title: 'Lack of Centralized Monitoring',
    summary:
      'Home and industrial IoT endpoints typically live in separate vendor apps, making holistic security visibility nearly impossible.',
    impact: 'Fragmented alerts slow down investigation and response.',
    color: '#0066FF',
  },
]

export const PIPELINE_STAGES = [
  {
    id: 'iot-devices',
    step: '01',
    title: 'IoT Devices',
    shortTitle: 'IoT Devices',
    subtitle: 'Connected endpoints',
    whatItDoes:
      'Smart cameras, locks, temperature sensors, energy meters, and industrial nodes generate compact operational events and periodic heartbeats.',
    whyImportant:
      'Every security insight begins with accurate, real-world telemetry from the devices operating across homes and facilities.',
    proposedTech: 'ESP32 / Simulated Edge Nodes',
    example:
      'Temperature Sensor TMP-07 sends routine ambient readings every 30 seconds, then suddenly spikes to 4.6× its normal rate.',
    simulationNote: 'TMP-07 emits an unusually frequent burst of telemetry packets.',
    color: '#0066FF',
  },
  {
    id: 'data-collection',
    step: '02',
    title: 'Data Collection',
    shortTitle: 'Data Collection',
    subtitle: 'Message ingestion',
    whatItDoes:
      'A lightweight broker receives incoming messages from distributed IoT devices and forwards them cleanly to the monitoring backend.',
    whyImportant:
      'Decoupling devices from analysis keeps communication reliable even when hundreds of lightweight sensors publish simultaneously.',
    proposedTech: 'MQTT Broker',
    example:
      'MQTT topic sentinel/server-room/tmp-07 queues each incoming burst with timestamps for immediate processing.',
    simulationNote: 'Telemetry burst collected on topic sentinel/server-room/tmp-07.',
    color: '#0284C7',
  },
  {
    id: 'authentication',
    step: '03',
    title: 'Device Authentication',
    shortTitle: 'Authentication',
    subtitle: 'Identity check',
    whatItDoes:
      'Validates each device token or signed credential so untrusted endpoints cannot impersonate legitimate sensors or inject false readings.',
    whyImportant:
      'Prevents spoofing attacks and guarantees that downstream anomaly scoring evaluates verified device identities.',
    proposedTech: 'Device Tokens / FastAPI Middleware',
    example:
      'TMP-07 passes identity verification, confirming the unusual burst truly came from a registered Server Room A sensor.',
    simulationNote: 'Device token verified — registered node TMP-07 confirmed.',
    color: '#00A8E8',
  },
  {
    id: 'ai-detection',
    step: '04',
    title: 'AI Anomaly Detection',
    shortTitle: 'AI Detection',
    subtitle: 'Behavior analysis',
    whatItDoes:
      'Compares live packet frequency, timing, and event patterns against learned normal baselines to spot subtle or sudden deviations.',
    whyImportant:
      'Static rules miss novel threats; statistical and ML-based models highlight unusual behavior without needing exact attack signatures.',
    proposedTech: 'Python · Scikit-learn (Isolation Forest)',
    example:
      'The proposed detector flags TMP-07’s 94 req/min spike as a strong outlier compared with its 20 req/min baseline.',
    simulationNote: 'Anomaly score spiked — frequency deviates 4.6× from baseline.',
    color: '#8B5CF6',
  },
  {
    id: 'risk-assessment',
    step: '05',
    title: 'Risk Assessment',
    shortTitle: 'Risk Assessment',
    subtitle: 'Severity scoring',
    whatItDoes:
      'Combines anomaly confidence, device criticality, and event duration into a clear Low, Medium, or High risk classification.',
    whyImportant:
      'Prioritizes what matters most so operators can focus immediately on genuine security concerns instead of alert fatigue.',
    proposedTech: 'Rule + Score Engine (Python)',
    example:
      'Because TMP-07 sits in Server Room A and shows a sustained frequency spike without unauthorized login attempts, risk is scored Medium.',
    simulationNote: 'Risk assessed as Medium (Server Room A thermal sensor).',
    color: '#F59E0B',
  },
  {
    id: 'security-alerts',
    step: '06',
    title: 'Security Alerts',
    shortTitle: 'Security Alerts',
    subtitle: 'Human-readable alerts',
    whatItDoes:
      'Translates technical telemetry into concise, understandable push notifications explaining which device triggered and why.',
    whyImportant:
      'Fast comprehension dramatically reduces response time for both technical teams and everyday users.',
    proposedTech: 'In-App Event Stream / WebSockets',
    example:
      'SENTINEL surfaces a frosted-glass alert: “Unusual activity detected from your temperature sensor. Risk: Medium.”',
    simulationNote: 'Simulated SENTINEL notification dispatched to operator.',
    color: '#F59E0B',
  },
  {
    id: 'dashboard',
    step: '07',
    title: 'Dashboard',
    shortTitle: 'Dashboard',
    subtitle: 'Centralized view',
    whatItDoes:
      'Brings device status, historical telemetry charts, risk timelines, and guided isolation controls together in one workspace.',
    whyImportant:
      'Gives teams a single source of truth to verify incidents, investigate patterns, and maintain long-term device health.',
    proposedTech: 'React UI · SQLite Event Store',
    example:
      'Operators review TMP-07’s timeline beside surrounding sensors and decide whether to inspect or simulate isolating the node.',
    simulationNote: 'Incident logged for review in future centralized dashboard.',
    color: '#10B981',
  },
]

export const COMPARISON_MODES = {
  without: {
    label: 'Without SENTINEL',
    headline: 'Siloed apps. Blind spots.',
    summary:
      'Each device reports only to its own vendor app. Abnormal reporting spikes and unauthorized access attempts blend silently into daily noise.',
    metrics: [
      { label: 'Visibility', value: 'Fragmented', tone: 'muted' },
      { label: 'Suspicious Activity', value: 'Unnoticed', tone: 'danger' },
      { label: 'Alerts', value: 'None unified', tone: 'muted' },
    ],
    devices: [
      { id: 'smart-camera', name: 'Smart Camera', status: 'Unknown', tone: 'muted' },
      { id: 'smart-lock', name: 'Smart Lock', status: 'Separate app', tone: 'muted' },
      { id: 'temperature-sensor', name: 'Temperature Sensor', status: 'Unnoticed spike', tone: 'danger' },
      { id: 'energy-meter', name: 'Energy Meter', status: 'Silent drop', tone: 'muted' },
      { id: 'industrial-sensor', name: 'Industrial Sensor', status: 'No central log', tone: 'muted' },
    ],
  },
  with: {
    label: 'With SENTINEL',
    headline: 'Centralized clarity. Early warnings.',
    summary:
      'Every endpoint streams into a unified security view. SENTINEL highlights abnormal frequency spikes immediately and surfaces a clear simulated alert.',
    metrics: [
      { label: 'Visibility', value: 'Centralized', tone: 'primary' },
      { label: 'Suspicious Activity', value: 'Flagged early', tone: 'warning' },
      { label: 'Alerts', value: 'Clear & guided', tone: 'success' },
    ],
    devices: [
      { id: 'smart-camera', name: 'Smart Camera', status: 'Starting up', tone: 'primary' },
      { id: 'smart-lock', name: 'Smart Lock', status: 'Online · Safe', tone: 'success' },
      { id: 'temperature-sensor', name: 'Temperature Sensor', status: 'Flagged · 4.6×', tone: 'warning' },
      { id: 'energy-meter', name: 'Energy Meter', status: 'Offline noted', tone: 'muted' },
      { id: 'industrial-sensor', name: 'Industrial Sensor', status: 'Access alert', tone: 'danger' },
    ],
  },
}

export const TECH_STACK = [
  {
    id: 'react',
    name: 'React',
    role: 'Frontend Interface',
    status: 'Implemented',
    description:
      'Builds reusable UI components, interactive visualizations, smooth routing, and the responsive SENTINEL web experience you are viewing now.',
    color: '#0066FF',
  },
  {
    id: 'python',
    name: 'Python',
    role: 'Security & Data Logic',
    status: 'Planned',
    description:
      'Will power telemetry processing, baseline comparisons, risk scoring rules, and future machine-learning pipelines.',
    color: '#0284C7',
  },
  {
    id: 'fastapi',
    name: 'FastAPI',
    role: 'Backend API Layer',
    status: 'Planned',
    description:
      'A fast, modern Python web framework planned to expose device status APIs, alert feeds, and authenticated client endpoints.',
    color: '#10B981',
  },
  {
    id: 'mqtt',
    name: 'MQTT',
    role: 'IoT Messaging Protocol',
    status: 'Planned',
    description:
      'A lightweight publish-subscribe protocol ideal for resource-constrained smart home and industrial sensors sending frequent updates.',
    color: '#8B5CF6',
  },
  {
    id: 'scikit-learn',
    name: 'Scikit-learn',
    role: 'Anomaly Detection ML',
    status: 'Planned',
    description:
      'Planned Python machine-learning toolkit (such as Isolation Forest) to detect unusual device frequency and timing patterns.',
    color: '#F59E0B',
  },
  {
    id: 'sqlite',
    name: 'SQLite',
    role: 'Event Storage',
    status: 'Planned',
    description:
      'A compact, zero-setup relational database planned to store registered device profiles, simulated telemetry logs, and alert history.',
    color: '#64748B',
  },
]
