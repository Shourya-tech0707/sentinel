import { useId } from 'react'
import SentinelLogo from './SentinelLogo.jsx'

function SentinelHub({
  phase = 'init',
  hasAlert = false,
  compact = false,
  logoSize,
}) {
  const rawId = useId()
  const idPrefix = `hub-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  const statusLabel = hasAlert
    ? 'ANOMALY FLAGGED'
    : phase === 'init'
      ? 'INITIALIZING'
      : phase === 'connect'
        ? 'CONNECTING NODES'
        : 'MONITORING ACTIVE'

  const statusTone = hasAlert
    ? 'hub-status--alert'
    : phase === 'monitor' || phase === 'events' || phase === 'ready'
      ? 'hub-status--active'
      : 'hub-status--init'

  const resolvedLogoSize = logoSize || (compact ? 64 : 84)

  return (
    <div
      className={`sentinel-hub ${compact ? 'sentinel-hub--compact' : ''} ${
        hasAlert ? 'sentinel-hub--alert' : ''
      }`.trim()}
    >
      {/* Ambient electric-blue glow beneath the isometric platform */}
      <div className="sentinel-hub__glow" aria-hidden="true" />

      {/* Concentric isometric scanning rings */}
      <div className="sentinel-hub__rings" aria-hidden="true">
        <span className="sentinel-hub__ring sentinel-hub__ring--1" />
        <span className="sentinel-hub__ring sentinel-hub__ring--2" />
        <span className="sentinel-hub__ring sentinel-hub__ring--3" />
      </div>

      {/* Isometric layered security platform */}
      <div className="sentinel-hub__platform">
        <svg
          className="sentinel-hub__base-svg"
          viewBox="0 0 260 156"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${idPrefix}-top`} x1="30" y1="16" x2="230" y2="128" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
              <stop offset="55%" stopColor="#E0F2FE" stopOpacity="0.94" />
              <stop offset="100%" stopColor="#DBEAFE" stopOpacity="0.92" />
            </linearGradient>
            <linearGradient id={`${idPrefix}-left`} x1="16" y1="78" x2="130" y2="148" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0066FF" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
            <linearGradient id={`${idPrefix}-right`} x1="130" y1="148" x2="244" y2="78" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1D4ED8" />
              <stop offset="100%" stopColor="#00A8FF" />
            </linearGradient>
            <linearGradient id={`${idPrefix}-rim`} x1="40" y1="22" x2="220" y2="122" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#00D4FF" stopOpacity="0.65" />
              <stop offset="50%" stopColor="#0066FF" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.55" />
            </linearGradient>
          </defs>

          {/* Soft ground drop shadow */}
          <ellipse cx="130" cy="116" rx="108" ry="34" fill="#0066FF" fillOpacity="0.12" />

          {/* Lower extruded bevel deck */}
          <path
            d="M 16 74 L 130 132 L 244 74 L 244 92 L 130 150 L 16 92 Z"
            fill={`url(#${idPrefix}-left)`}
            fillOpacity="0.9"
          />
          <path
            d="M 130 132 L 244 74 L 244 92 L 130 150 Z"
            fill={`url(#${idPrefix}-right)`}
            fillOpacity="0.92"
          />

          {/* Primary isometric glass deck top */}
          <path
            d="M 130 16 L 244 74 L 130 132 L 16 74 Z"
            fill={`url(#${idPrefix}-top)`}
            stroke={`url(#${idPrefix}-rim)`}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />

          {/* Inner recessed circuit deck frame */}
          <path
            d="M 130 30 L 216 74 L 130 118 L 44 74 Z"
            fill="#F0F7FF"
            fillOpacity="0.72"
            stroke="#0066FF"
            strokeOpacity="0.28"
            strokeWidth="1.2"
            strokeDasharray="6 4"
          />

          {/* Subtle corner port highlights */}
          <circle cx="56" cy="54" r="3" fill="#00D4FF" fillOpacity="0.7" />
          <circle cx="204" cy="54" r="3" fill="#00D4FF" fillOpacity="0.7" />
          <circle cx="56" cy="94" r="3" fill="#0066FF" fillOpacity="0.65" />
          <circle cx="204" cy="94" r="3" fill="#8B5CF6" fillOpacity="0.65" />
          <circle cx="130" cy="126" r="3.2" fill="#00D4FF" fillOpacity="0.8" />
        </svg>

        {/* Preserved reusable circuit SENTINEL logo centered on the hub */}
        <div className="sentinel-hub__logo-wrap">
          <SentinelLogo size={resolvedLogoSize} animated />
        </div>
      </div>

      {/* Monitoring status indicator */}
      <div className={`hub-status ${statusTone}`}>
        <span className="hub-status__dot" aria-hidden="true" />
        <span className="hub-status__text">{statusLabel}</span>
      </div>
    </div>
  )
}

export default SentinelHub
