/*
  Isometric SVG connection path from one IoT device toward the SENTINEL hub.
  Uses normalized pathLength="100" so drawing and pulse animations stay smooth.
*/

const CONNECTION_COLORS = {
  idle: '#60A5FA',
  startup: '#0066FF',
  normal: '#10B981',
  warning: '#F59E0B',
  offline: '#94A3B8',
  alert: '#EF4444',
}

function NetworkConnection({
  device,
  status = 'idle',
  connected = false,
  showPulses = false,
  isSelected = false,
}) {
  const strokeColor = CONNECTION_COLORS[status] || CONNECTION_COLORS.idle
  const isThreat = status === 'warning' || status === 'alert'
  const isOffline = status === 'offline'

  // Extract hub endpoint coordinates (last pair in path string)
  const parts = device.path.trim().split(/\s+/)
  const hubY = Number(parts[parts.length - 1])
  const hubX = Number(parts[parts.length - 2])

  return (
    <g
      className={`net-conn net-conn--${status} ${connected ? 'net-conn--connected' : ''} ${
        isSelected ? 'net-conn--selected' : ''
      }`.trim()}
    >
      {/* Wide translucent PCB ribbon track for isometric depth */}
      <path
        className="net-conn__ribbon"
        d={device.path}
        pathLength="100"
        fill="none"
        stroke={strokeColor}
        strokeWidth={isSelected || isThreat ? 8 : 6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Crisp main connection line */}
      <path
        className="net-conn__line"
        d={device.path}
        pathLength="100"
        fill="none"
        stroke={strokeColor}
        strokeWidth={isSelected || isThreat ? 2.6 : 2}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={isOffline ? '6 6' : undefined}
      />

      {/* Travelling data signals (device -> hub) */}
      {connected && showPulses && !isOffline && (
        <g className="net-conn__pulses" strokeLinecap="round" strokeLinejoin="round">
          <path
            className={`net-conn__pulse ${
              isThreat ? 'net-conn__pulse--threat' : 'net-conn__pulse--normal'
            }`}
            d={device.path}
            pathLength="100"
            fill="none"
            stroke={isThreat ? strokeColor : '#00D4FF'}
            strokeWidth={isThreat ? 4.4 : 3.4}
          />
          <path
            className={`net-conn__pulse-core ${
              isThreat ? 'net-conn__pulse--threat' : 'net-conn__pulse--normal'
            }`}
            d={device.path}
            pathLength="100"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={isThreat ? 1.8 : 1.4}
          />

          {/* Subtle secondary return pulse from hub -> device during calm monitoring */}
          {status === 'normal' && (
            <path
              className="net-conn__pulse-return"
              d={device.path}
              pathLength="100"
              fill="none"
              stroke="#0066FF"
              strokeWidth="2.4"
            />
          )}
        </g>
      )}

      {/* Hub port terminal node */}
      <circle
        className="net-conn__port"
        cx={hubX}
        cy={hubY}
        r={isThreat ? 5 : 4}
        fill={isOffline ? '#CBD5E1' : '#FFFFFF'}
        stroke={strokeColor}
        strokeWidth="2"
      />
    </g>
  )
}

export default NetworkConnection
