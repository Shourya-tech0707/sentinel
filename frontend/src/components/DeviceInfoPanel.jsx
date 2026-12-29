import { NETWORK_STATUS_META } from '../data/landingContent.js'

function DeviceInfoPanel({ device }) {
  if (!device) {
    return (
      <aside className="relay-info relay-info--empty" aria-live="polite">
        <span className="relay-info__sim-pill">Simulated Telemetry</span>
        <h3 className="relay-info__title">Select a connected device</h3>
        <p className="relay-info__text">
          Click any IoT node in the SENTINEL relay diagram to trigger a live signal pulse
          and inspect its simulated operational status, security condition, and monitoring scope.
        </p>
      </aside>
    )
  }

  const meta = NETWORK_STATUS_META[device.status] || NETWORK_STATUS_META.online

  return (
    <aside className="relay-info" key={device.id} aria-live="polite">
      <div className="relay-info__top">
        <span className="relay-info__code">{device.deviceCode}</span>
        <span className="relay-info__sim-pill">Simulated Data</span>
      </div>

      <h3 className="relay-info__title">{device.name}</h3>
      <p className="relay-info__category">
        {device.category} · {device.zone}
      </p>

      <div className="relay-info__status-grid">
        <div className="relay-info__metric">
          <span className="relay-info__metric-label">Operational Status</span>
          <span
            className="relay-status-pill"
            style={{
              color: meta.color,
              backgroundColor: meta.softBg,
              borderColor: meta.border,
            }}
          >
            <span
              className="relay-status-pill__dot"
              style={{ backgroundColor: meta.color }}
              aria-hidden="true"
            />
            {meta.label}
          </span>
        </div>

        <div className="relay-info__metric">
          <span className="relay-info__metric-label">Security Condition</span>
          <span className="relay-info__metric-value">{device.securityCondition}</span>
        </div>

        <div className="relay-info__metric">
          <span className="relay-info__metric-label">Request Rate</span>
          <span className="relay-info__metric-value">{device.packetRate}</span>
        </div>

        <div className="relay-info__metric">
          <span className="relay-info__metric-label">Last Seen</span>
          <span className="relay-info__metric-value">{device.lastSeen}</span>
        </div>
      </div>

      <p className="relay-info__summary">{device.summary}</p>

      <div className="relay-info__monitor-box">
        <span className="relay-info__monitor-label">What SENTINEL monitors</span>
        <p className="relay-info__monitor-text">{device.monitors}</p>
      </div>
    </aside>
  )
}

export default DeviceInfoPanel
