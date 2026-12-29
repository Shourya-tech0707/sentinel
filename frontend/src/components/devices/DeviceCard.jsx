import { useEffect, useRef, useState } from 'react'
import {
  getDeviceArtworkId,
  HEALTH_META,
  ISOLATION_META,
  OPERATIONAL_META,
  RISK_META,
} from '../../data/simulatedDevices.js'
import { DeviceArtwork } from '../IoTDevice.jsx'
import DeviceStatusBadge from './DeviceStatusBadge.jsx'

function getDeviceAccent(device) {
  if (device.isolated) return '#8B5CF6'
  if (device.operationalStatus === 'offline' || device.operationalStatus === 'shutting_down') {
    return '#64748B'
  }
  if (device.securityRisk === 'high') return '#EF4444'
  if (device.securityRisk === 'medium' || device.health === 'warning') return '#F59E0B'
  if (device.operationalStatus === 'starting' || device.operationalStatus === 'restarting') {
    return '#0066FF'
  }
  return '#10B981'
}

function DeviceCard({
  device,
  viewMode = 'grid',
  isSelected = false,
  onSelect,
  onEdit,
  onRemove,
  onIsolate,
  onRestore,
}) {
  const cardRef = useRef(null)
  const menuRef = useRef(null)
  const [menuOpen, setMenuOpen] = useState(false)

  const hasMenu = Boolean(onEdit || onRemove || onIsolate || onRestore)
  const accent = getDeviceAccent(device)
  const artworkId = getDeviceArtworkId(device)

  const opMeta = OPERATIONAL_META[device.operationalStatus] || OPERATIONAL_META.online
  const healthMeta = HEALTH_META[device.health] || HEALTH_META.healthy
  const riskMeta = RISK_META[device.securityRisk] || RISK_META.low

  useEffect(() => {
    if (!menuOpen) return undefined
    const handleOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false)
      }
    }
    const handleKey = (event) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', handleOutside)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('pointerdown', handleOutside)
      window.removeEventListener('keydown', handleKey)
    }
  }, [menuOpen])

  const handleMouseMove = (event) => {
    const node = cardRef.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    node.style.setProperty('--mx', `${event.clientX - rect.left}px`)
    node.style.setProperty('--my', `${event.clientY - rect.top}px`)
  }

  return (
    <article
      ref={cardRef}
      className={`dev-card dev-card--${viewMode} dev-card--op-${device.operationalStatus} ${
        device.isolated ? 'dev-card--isolated' : ''
      } ${isSelected ? 'dev-card--selected' : ''}`.trim()}
      style={{ '--dev-accent': accent }}
      onMouseMove={handleMouseMove}
    >
      <div className="dev-card__spotlight" aria-hidden="true" />

      {/* Reused Isometric SVG Device Illustration */}
      <div className="dev-card__art">
        <svg viewBox="0 0 132 118" fill="none" aria-hidden="true">
          <DeviceArtwork deviceId={artworkId} accent={accent} />
        </svg>

        {hasMenu && (
          <div className="dev-card__menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="dev-card__menu-btn"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-label={`Actions for ${device.name}`}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
                <circle cx="8" cy="3" r="1.4" />
                <circle cx="8" cy="8" r="1.4" />
                <circle cx="8" cy="13" r="1.4" />
              </svg>
            </button>

            {menuOpen && (
              <div className="dev-card__menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onSelect(device.id)
                  }}
                >
                  Inspect Details
                </button>
                {onEdit && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onEdit(device)
                    }}
                  >
                    Edit Device
                  </button>
                )}
                {device.isolated && onRestore && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onRestore(device.id)
                    }}
                  >
                    Restore Device
                  </button>
                )}
                {!device.isolated && onIsolate && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onIsolate(device.id)
                    }}
                  >
                    Isolate Device
                  </button>
                )}
                {onRemove && (
                  <button
                    type="button"
                    role="menuitem"
                    className="dev-card__menu-danger"
                    onClick={() => {
                      setMenuOpen(false)
                      onRemove(device)
                    }}
                  >
                    Remove Device
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="dev-card__content">
        <div className="dev-card__top-meta">
          <span className="dev-card__id">{device.code}</span>
          <span className="dev-card__type">{device.deviceType || device.type}</span>
        </div>

        <h3 className="dev-card__name">{device.name}</h3>
        <p className="dev-card__zone">
          {device.zone}
          {device.reportingInterval ? ` · Every ${device.reportingInterval}s` : ''}
        </p>

        {/* Independent Operational Status, Health, Security Risk, & Isolation badges */}
        <div className="dev-card__badges">
          <DeviceStatusBadge meta={opMeta} variant={device.operationalStatus} />
          <DeviceStatusBadge meta={healthMeta} variant={device.health} prefix="Health" />
          <DeviceStatusBadge meta={riskMeta} variant={device.securityRisk} />
          {device.isolated && (
            <DeviceStatusBadge meta={ISOLATION_META.isolated} variant="warning" />
          )}
        </div>

        {/* Simulated Sensor Readings */}
        <div className="dev-card__readings">
          {device.readings.map((reading) => (
            <div
              key={reading.key}
              className={`dev-reading ${reading.abnormal ? 'dev-reading--abnormal' : ''}`.trim()}
            >
              <span className="dev-reading__label">{reading.label}</span>
              <span className="dev-reading__value">{reading.value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Card Footer CTA */}
      <div className="dev-card__footer">
        <span className="dev-card__sim-note">
          {device.isBackendDevice ? 'Account' : 'Simulated'}
        </span>
        <button
          type="button"
          className="dev-explore-btn"
          onClick={() => onSelect(device.id)}
        >
          <span>Explore Device</span>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
            <path
              d="M3.5 8H12.5M9 4.5L12.5 8L9 11.5"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
    </article>
  )
}

export default DeviceCard
