import { usePreferences } from '../../context/PreferencesContext.jsx'
import { getDeviceArtworkId } from '../../data/simulatedDevices.js'
import { DeviceArtwork } from '../IoTDevice.jsx'
import SentinelLogo from '../SentinelLogo.jsx'

function getDeviceVisual(device, t) {
  if (device.isolated) {
    return { color: '#8B5CF6', label: t('device.isolated'), stateKey: 'isolated' }
  }
  if (device.operationalStatus === 'offline' || device.operationalStatus === 'shutting_down') {
    return { color: '#64748B', label: t('device.offline'), stateKey: 'offline' }
  }
  if (device.securityRisk === 'high') {
    return { color: '#DC2626', label: t('risk.Critical'), stateKey: 'alert' }
  }
  if (device.securityRisk === 'medium' || device.health === 'warning') {
    return { color: '#D97706', label: t('risk.Medium'), stateKey: 'warn' }
  }
  if (device.operationalStatus === 'starting' || device.operationalStatus === 'restarting') {
    return { color: '#0066FF', label: t('device.starting'), stateKey: 'starting' }
  }
  if (device.securityRisk === 'unknown') {
    return { color: '#0066FF', label: 'Online · Risk pending', stateKey: 'ok' }
  }
  return { color: '#059669', label: t('device.online'), stateKey: 'ok' }
}

/*
  Automatically arranges ANY number of devices around the central SENTINEL logo
  in clean concentric radial rings so illustrations and labels never overlap.
*/
function computeConcentricRadial(devices, t) {
  const count = devices.length
  const rings = []
  let idx = 0
  let ringIndex = 0

  while (idx < count) {
    const cap = ringIndex === 0 ? 8 : 12
    const slice = devices.slice(idx, idx + cap)
    rings.push({ ringIndex, items: slice })
    idx += slice.length
    ringIndex += 1
  }

  const ringCount = Math.max(1, rings.length)
  // Expand viewBox height gently only when extra concentric rings are needed
  const vbWidth = 1000
  const vbHeight = ringCount === 1 ? 540 : 540 + (ringCount - 1) * 230
  const cx = vbWidth / 2
  const cy = vbHeight / 2

  const nodes = []
  rings.forEach(({ ringIndex: rIdx, items }) => {
    const rx = rIdx === 0 ? (items.length <= 5 ? 320 : 355) : 355 + rIdx * 115
    const ry = rIdx === 0 ? (items.length <= 5 ? 190 : 205) : 205 + rIdx * 125
    const startAngle = rIdx === 0 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / items.length

    items.forEach((device, i) => {
      const angle = startAngle + (Math.PI * 2 * i) / Math.max(1, items.length)
      const x = Math.round(cx + Math.cos(angle) * rx)
      const y = Math.round(cy + Math.sin(angle) * ry)
      nodes.push({ device, x, y, visual: getDeviceVisual(device, t) })
    })
  })

  return { vbWidth, vbHeight, cx, cy, ringCount, nodes }
}

function DashboardTopology({
  devices,
  isBackendMode = false,
  selectedDeviceId,
  onSelectDevice,
  onAddDeviceClick,
}) {
  const { t } = usePreferences()
  const { vbWidth, vbHeight, cx, cy, ringCount, nodes } = computeConcentricRadial(devices, t)
  const hasAttention = nodes.some(
    (n) => n.visual.stateKey === 'alert' || n.visual.stateKey === 'warn',
  )

  return (
    <section
      className="dash-card dash-topology radial-map-card"
      aria-labelledby="dash-topology-heading"
    >
      <div className="dash-card__header">
        <div>
          <h2 id="dash-topology-heading" className="dash-card__title">
            {t('map.title')}
          </h2>
          <p className="dash-card__sub">
            {devices.length === 0
              ? t('map.emptyTitle')
              : isBackendMode
                ? 'Visual map of devices registered to your account. Tap any device to inspect details.'
                : t('map.subtitle')}
          </p>
        </div>

        <span
          className={`dash-pill ${
            devices.length === 0
              ? 'dash-pill--info'
              : hasAttention
                ? 'dash-pill--warning'
                : 'dash-pill--ok'
          }`}
        >
          {devices.length === 0
            ? t('map.noDevices')
            : hasAttention
              ? t('map.needsAttention')
              : t('map.allNormal')}
        </span>
      </div>

      {devices.length === 0 ? (
        <div className="simple-empty">
          <p>{t('map.emptyTitle')}</p>
          {onAddDeviceClick && (
            <button
              type="button"
              className="dash-action-btn dash-action-btn--primary"
              onClick={onAddDeviceClick}
            >
              {t('map.emptyCta')}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Lightweight responsive SVG + HTML radial map (desktop & tablet) */}
          <div
            className="radial-stage"
            style={{ aspectRatio: `${vbWidth} / ${vbHeight}` }}
          >
            <svg
              className="radial-stage__svg"
              viewBox={`0 0 ${vbWidth} ${vbHeight}`}
              preserveAspectRatio="xMidYMid meet"
              aria-hidden="true"
            >
              {/* Soft guide circles for visual clarity */}
              <circle
                cx={cx}
                cy={cy}
                r={ringCount === 1 ? 195 : 210}
                fill="none"
                stroke="#0066FF"
                strokeOpacity="0.1"
                strokeWidth="1.5"
                strokeDasharray="6 6"
              />
              {ringCount > 1 && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={330}
                  fill="none"
                  stroke="#0066FF"
                  strokeOpacity="0.08"
                  strokeWidth="1.5"
                  strokeDasharray="6 6"
                />
              )}

              {/* Radial connection lines + animated communication pulse */}
              {nodes.map(({ device, x, y, visual }) => {
                const isInactive =
                  visual.stateKey === 'offline' || visual.stateKey === 'isolated'
                const isUrgent =
                  visual.stateKey === 'alert' || visual.stateKey === 'warn'
                const isSelected = device.id === selectedDeviceId
                const pathD = `M ${x} ${y} L ${cx} ${cy}`

                return (
                  <g key={device.id}>
                    <path
                      d={pathD}
                      fill="none"
                      stroke={visual.color}
                      strokeWidth={isSelected ? 3.2 : 2.1}
                      strokeOpacity={isInactive ? 0.38 : 0.72}
                      strokeDasharray={isInactive ? '7 7' : undefined}
                      strokeLinecap="round"
                    />
                    {!isInactive && (
                      <path
                        className={`dash-topo-pulse ${isUrgent ? 'dash-topo-pulse--fast' : ''}`.trim()}
                        d={pathD}
                        pathLength="100"
                        fill="none"
                        stroke={isUrgent ? visual.color : '#00D4FF'}
                        strokeWidth={isUrgent ? 4.4 : 3.2}
                        strokeLinecap="round"
                      />
                    )}
                  </g>
                )
              })}
            </svg>

            {/* Central SENTINEL Hub */}
            <div
              className="radial-hub"
              style={{
                left: `${(cx / vbWidth) * 100}%`,
                top: `${(cy / vbHeight) * 100}%`,
              }}
            >
              <span className="dash-topo-hub__ring" aria-hidden="true" />
              <div className="dash-topo-hub__core">
                <SentinelLogo size={64} animated />
              </div>
              <span className="dash-topo-hub__label">SENTINEL</span>
            </div>

            {/* Concentric Device Buttons */}
            {nodes.map(({ device, x, y, visual }) => {
              const isInactive =
                visual.stateKey === 'offline' || visual.stateKey === 'isolated'
              const isSelected = device.id === selectedDeviceId

              return (
                <button
                  key={device.id}
                  type="button"
                  className={`radial-node ${isInactive ? 'radial-node--inactive' : ''} ${
                    isSelected ? 'radial-node--selected' : ''
                  }`.trim()}
                  style={{
                    left: `${(x / vbWidth) * 100}%`,
                    top: `${(y / vbHeight) * 100}%`,
                    '--node-color': visual.color,
                  }}
                  onClick={() => onSelectDevice(device.id)}
                  aria-label={`${device.name} — ${visual.label}. Click for details.`}
                >
                  <span className="radial-node__art">
                    <svg viewBox="0 0 132 118" fill="none" aria-hidden="true">
                      <DeviceArtwork deviceId={getDeviceArtworkId(device)} accent={visual.color} />
                    </svg>
                  </span>
                  <span className="radial-node__name">{device.name}</span>
                  <span className="radial-node__status" style={{ color: visual.color }}>
                    <span
                      className="radial-node__dot"
                      style={{ backgroundColor: visual.color }}
                      aria-hidden="true"
                    />
                    {visual.label}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Mobile Friendly Stacked List */}
          <div className="dash-topo-mobile">
            {nodes.map(({ device, visual }) => (
              <button
                key={device.id}
                type="button"
                className="dash-topo-mobile-item"
                onClick={() => onSelectDevice(device.id)}
              >
                <svg viewBox="0 0 132 118" width="58" height="52" fill="none" aria-hidden="true">
                  <DeviceArtwork deviceId={getDeviceArtworkId(device)} accent={visual.color} />
                </svg>
                <div className="dash-topo-mobile-item__info">
                  <strong>{device.name}</strong>
                  <span style={{ color: visual.color }}>{visual.label}</span>
                </div>
              </button>
            ))}
          </div>

          <p className="radial-map-note">
            {isBackendMode
              ? 'Logical device visualization — shows registered devices and their current monitoring status, not a discovered physical network topology.'
              : t('map.note')}
          </p>
        </>
      )}
    </section>
  )
}

export default DashboardTopology