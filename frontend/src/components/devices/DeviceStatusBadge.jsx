/*
  Accessible status badge that pairs color with both an explicit shape icon
  and readable text label (never relies on color alone).
*/
function StatusIcon({ variant }) {
  switch (variant) {
    case 'online':
    case 'healthy':
    case 'low':
      return (
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" aria-hidden="true">
          <circle cx="6" cy="6" r="4.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.4" />
          <path d="M4 6.1L5.4 7.5L8.2 4.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'warning':
    case 'medium':
      return (
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" aria-hidden="true">
          <path d="M6 1.6L10.6 10H1.4L6 1.6Z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M6 4.6V7.1M6 8.5H6.01" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      )
    case 'high':
    case 'fault':
    case 'alert':
      return (
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" aria-hidden="true">
          <path d="M6 1.5L10.5 6L6 10.5L1.5 6L6 1.5Z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M6 4.1V6.6M6 8.1H6.01" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      )
    case 'starting':
    case 'restarting':
      return (
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" aria-hidden="true" className="dev-badge__spin">
          <path d="M6 1.8A4.2 4.2 0 1 1 2.2 7.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" aria-hidden="true">
          <circle cx="6" cy="6" r="4" stroke="currentColor" strokeWidth="1.5" />
          <path d="M4.2 6H7.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      )
  }
}

function DeviceStatusBadge({ meta, variant, prefix, className = '' }) {
  return (
    <span
      className={`dev-badge ${className}`.trim()}
      style={{
        color: meta.color,
        backgroundColor: meta.softBg,
        borderColor: meta.border,
      }}
    >
      <StatusIcon variant={variant} />
      <span>
        {prefix ? `${prefix}: ` : ''}
        {meta.label}
      </span>
    </span>
  )
}

export default DeviceStatusBadge
