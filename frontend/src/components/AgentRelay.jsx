import { NETWORK_STATUS_META } from '../data/landingContent.js'
import SentinelLogo from './SentinelLogo.jsx'

function RelayDeviceIcon({ id }) {
  switch (id) {
    case 'smart-camera':
      return (
        <svg viewBox="0 0 24 24" fill="none" width="20" height="20" aria-hidden="true">
          <path
            d="M3 8.5L13.5 5L17.5 11.5L7 15L3 8.5Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <circle cx="15.8" cy="11.2" r="2.2" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.4" />
          <path d="M5 14V19H10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'smart-lock':
      return (
        <svg viewBox="0 0 24 24" fill="none" width="20" height="20" aria-hidden="true">
          <rect x="6" y="10.5" width="12" height="9.5" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
          <path d="M8.5 10.5V7.8C8.5 5.7 10.1 4 12 4C13.9 4 15.5 5.7 15.5 7.8V10.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="12" cy="15.2" r="1.4" fill="currentColor" />
        </svg>
      )
    case 'temperature-sensor':
      return (
        <svg viewBox="0 0 24 24" fill="none" width="20" height="20" aria-hidden="true">
          <path
            d="M14 14.4V6A2 2 0 0 0 10 6V14.4A4 4 0 1 0 14 14.4Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="17.2" r="1.8" fill="currentColor" />
          <path d="M12 10.5V16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      )
    case 'energy-meter':
      return (
        <svg viewBox="0 0 24 24" fill="none" width="20" height="20" aria-hidden="true">
          <rect x="4.5" y="4.5" width="15" height="15" rx="3" stroke="currentColor" strokeWidth="1.7" />
          <path
            d="M13 7.8L9.5 12.6H12L11 16.4L14.5 11.4H12L13 7.8Z"
            fill="currentColor"
          />
        </svg>
      )
    case 'industrial-sensor':
      return (
        <svg viewBox="0 0 24 24" fill="none" width="20" height="20" aria-hidden="true">
          <rect x="5" y="10" width="14" height="9.5" rx="2" stroke="currentColor" strokeWidth="1.7" />
          <path d="M8.5 10V5.5M15.5 10V4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="8.5" cy="4.5" r="1.2" fill="currentColor" />
          <circle cx="15.5" cy="3.8" r="1.2" fill="currentColor" />
          <path d="M9 14.8H15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      )
    default:
      return null
  }
}

/*
  SENTINEL-adapted AgentRelay component:
  - Central relay router houses the existing SENTINEL circuit logo
  - 5 independent IoT agent nodes with distinct operational & security states
  - Selecting a node triggers an animated signal pulse along its connection
*/
function AgentRelay({
  devices,
  selectedId,
  signalKey,
  onSelect,
}) {
  return (
    <div className="relay-board" aria-label="SENTINEL AgentRelay interactive network">
      {/* Desktop interactive relay canvas */}
      <div className="relay-stage">
        <svg
          className="relay-lines"
          viewBox="0 0 960 470"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          {devices.map((device) => {
            const meta = NETWORK_STATUS_META[device.status] || NETWORK_STATUS_META.online
            const isSelected = device.id === selectedId
            const isOffline = device.status === 'offline'

            return (
              <g key={device.id}>
                {/* Subtle wide guide track */}
                <path
                  d={device.path}
                  fill="none"
                  stroke={meta.color}
                  strokeWidth={isSelected ? 7 : 4}
                  strokeOpacity={isSelected ? 0.16 : 0.08}
                  strokeLinecap="round"
                />

                {/* Primary relay track */}
                <path
                  d={device.path}
                  fill="none"
                  stroke={meta.color}
                  strokeWidth={isSelected ? 2.6 : 1.7}
                  strokeOpacity={isOffline ? 0.42 : isSelected ? 0.92 : 0.56}
                  strokeDasharray={isOffline ? '6 6' : undefined}
                  strokeLinecap="round"
                />

                {/* Ambient slow pulse for active lines */}
                {!isOffline && (
                  <path
                    className={`relay-pulse ${
                      device.status === 'suspicious' || device.status === 'warning'
                        ? 'relay-pulse--alert'
                        : ''
                    }`.trim()}
                    d={device.path}
                    pathLength="100"
                    fill="none"
                    stroke={meta.color}
                    strokeWidth={isSelected ? 4 : 3}
                    strokeLinecap="round"
                  />
                )}

                {/* Dedicated burst pulse triggered every time a visitor clicks this device */}
                {isSelected && (
                  <path
                    key={`${device.id}-${signalKey}`}
                    className="relay-pulse-burst"
                    d={device.path}
                    pathLength="100"
                    fill="none"
                    stroke={isOffline ? '#64748B' : '#00D4FF'}
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                )}
              </g>
            )
          })}
        </svg>

        {/* Central SENTINEL Router Node */}
        <div className="relay-router" aria-label="SENTINEL central security router">
          <span className="relay-router__ring relay-router__ring--1" aria-hidden="true" />
          <span className="relay-router__ring relay-router__ring--2" aria-hidden="true" />
          <div className="relay-router__core">
            <SentinelLogo size={68} animated />
          </div>
          <span className="relay-router__label">SENTINEL Core</span>
        </div>

        {/* 5 Independent IoT Agent Nodes */}
        {devices.map((device) => {
          const meta = NETWORK_STATUS_META[device.status] || NETWORK_STATUS_META.online
          const isSelected = device.id === selectedId

          return (
            <button
              key={device.id}
              type="button"
              className={`relay-node relay-node--${device.status} ${
                isSelected ? 'relay-node--selected' : ''
              }`.trim()}
              style={{
                left: `${(device.position.x / 960) * 100}%`,
                top: `${(device.position.y / 470) * 100}%`,
                '--node-color': meta.color,
              }}
              onClick={() => onSelect(device.id)}
              aria-pressed={isSelected}
            >
              <span className="relay-node__icon" style={{ color: meta.color }}>
                <RelayDeviceIcon id={device.id} />
              </span>

              <span className="relay-node__body">
                <span className="relay-node__name">{device.name}</span>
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
                <span className="relay-node__cond">{device.securityCondition}</span>
              </span>
            </button>
          )
        })}
      </div>

      {/* Compact mobile list view */}
      <div className="relay-mobile-list">
        <div className="relay-router relay-router--compact">
          <div className="relay-router__core">
            <SentinelLogo size={54} animated />
          </div>
          <span className="relay-router__label">SENTINEL Core Router</span>
        </div>

        <div className="relay-mobile-grid">
          {devices.map((device) => {
            const meta = NETWORK_STATUS_META[device.status] || NETWORK_STATUS_META.online
            const isSelected = device.id === selectedId

            return (
              <button
                key={device.id}
                type="button"
                className={`relay-node relay-node--mobile relay-node--${device.status} ${
                  isSelected ? 'relay-node--selected' : ''
                }`.trim()}
                style={{ '--node-color': meta.color }}
                onClick={() => onSelect(device.id)}
                aria-pressed={isSelected}
              >
                <span className="relay-node__icon" style={{ color: meta.color }}>
                  <RelayDeviceIcon id={device.id} />
                </span>
                <span className="relay-node__body">
                  <span className="relay-node__name">{device.name}</span>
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
                  <span className="relay-node__cond">{device.securityCondition}</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default AgentRelay
