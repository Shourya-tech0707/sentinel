import { useId } from 'react'

function DeviceActivityChart({ series = [], color = '#0066FF', isOffline = false }) {
  const rawId = useId()
  const gradId = `chart-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  const width = 320
  const height = 96
  const padX = 8
  const padY = 10

  const step = series.length > 1 ? (width - padX * 2) / (series.length - 1) : 0
  const points = series.map((val, idx) => {
    const x = padX + idx * step
    const clamped = Math.max(0, Math.min(100, val))
    const y = height - padY - (clamped / 100) * (height - padY * 2)
    return { x, y }
  })

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ')

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height - 4} L ${points[0].x.toFixed(1)} ${height - 4} Z`
      : ''

  const latest = series[series.length - 1] ?? 0
  const lastPoint = points[points.length - 1]

  return (
    <div className="dev-chart">
      <div className="dev-chart__header">
        <span className="dev-chart__title">Activity Signal (Simulated)</span>
        <span className="dev-chart__value" style={{ color }}>
          {isOffline ? 'Idle · 0%' : `${latest}% intensity`}
        </span>
      </div>

      <svg
        className="dev-chart__svg"
        viewBox={`0 0 ${width} ${height}`}
        fill="none"
        role="img"
        aria-label={`Simulated activity trend currently at ${isOffline ? 0 : latest} percent`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Subtle reference lines */}
        <line x1="0" y1="24" x2={width} y2="24" stroke="#0F172A" strokeOpacity="0.06" strokeDasharray="3 4" />
        <line x1="0" y1="50" x2={width} y2="50" stroke="#0F172A" strokeOpacity="0.06" strokeDasharray="3 4" />
        <line x1="0" y1="76" x2={width} y2="76" stroke="#0F172A" strokeOpacity="0.06" strokeDasharray="3 4" />

        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        {linePath && (
          <path
            d={linePath}
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {lastPoint && (
          <>
            <circle cx={lastPoint.x} cy={lastPoint.y} r="6.5" fill={color} fillOpacity="0.2" />
            <circle cx={lastPoint.x} cy={lastPoint.y} r="3.4" fill="#FFFFFF" stroke={color} strokeWidth="2" />
          </>
        )}
      </svg>
    </div>
  )
}

export default DeviceActivityChart
