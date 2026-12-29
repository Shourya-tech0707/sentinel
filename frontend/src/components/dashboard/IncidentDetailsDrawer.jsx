import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  formatFullTimestamp,
  INCIDENT_RISK_META,
  INCIDENT_STATUS_META,
} from '../../data/dashboardData.js'

const CLOSE_MS = 240
const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function IncidentDetailsDrawer({
  incident,
  device,
  onClose,
  onAcknowledge,
  onResolve,
  onViewDevice,
  onIsolateDevice,
  onRestoreDevice,
}) {
  const [renderedIncident, setRenderedIncident] = useState(incident)
  const [isClosing, setIsClosing] = useState(false)
  const [confirmIsolate, setConfirmIsolate] = useState(false)

  const drawerRef = useRef(null)
  const closeBtnRef = useRef(null)
  const triggerRef = useRef(null)
  const savedScrollYRef = useRef(0)
  const openedPathRef = useRef('')
  const closeTimerRef = useRef(null)

  useEffect(() => {
    setConfirmIsolate(false)
    if (incident) {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      setRenderedIncident(incident)
      setIsClosing(false)
      return undefined
    }

    if (!renderedIncident) return undefined
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setRenderedIncident(null)
      setIsClosing(false)
      return undefined
    }

    setIsClosing(true)
    closeTimerRef.current = window.setTimeout(() => {
      setRenderedIncident(null)
      setIsClosing(false)
      closeTimerRef.current = null
    }, CLOSE_MS)

    return () => {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
    }
  }, [incident])

  const requestClose = useCallback(() => {
    if (isClosing) return
    setConfirmIsolate(false)
    onClose()
  }, [isClosing, onClose])

  const isActive = Boolean(incident)

  useEffect(() => {
    if (!isActive) return undefined

    savedScrollYRef.current = window.scrollY
    openedPathRef.current = window.location.pathname
    triggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    const body = document.body
    const html = document.documentElement
    const prevBodyOverflow = body.style.overflow
    const prevHtmlOverflow = html.style.overflow
    const prevPaddingRight = body.style.paddingRight

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
    body.style.overflow = 'hidden'
    html.style.overflow = 'hidden'
    if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`

    const focusTimer = window.setTimeout(() => {
      if (closeBtnRef.current) closeBtnRef.current.focus({ preventScroll: true })
    }, 0)

    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (confirmIsolate) {
          setConfirmIsolate(false)
        } else {
          requestClose()
        }
        return
      }

      if (event.key !== 'Tab' || !drawerRef.current) return
      const focusables = Array.from(
        drawerRef.current.querySelectorAll(FOCUSABLE_SELECTOR),
      ).filter((el) => el.offsetParent !== null)

      if (focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const activeEl = document.activeElement

      if (event.shiftKey) {
        if (activeEl === first || !drawerRef.current.contains(activeEl)) {
          event.preventDefault()
          last.focus({ preventScroll: true })
        }
      } else if (activeEl === last || !drawerRef.current.contains(activeEl)) {
        event.preventDefault()
        first.focus({ preventScroll: true })
      }
    }

    window.addEventListener('keydown', handleKey)

    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleKey)
      body.style.overflow = prevBodyOverflow
      html.style.overflow = prevHtmlOverflow
      body.style.paddingRight = prevPaddingRight
      if (
        window.location.pathname === openedPathRef.current &&
        window.scrollY !== savedScrollYRef.current
      ) {
        window.scrollTo({ top: savedScrollYRef.current, behavior: 'auto' })
      }
      if (triggerRef.current && triggerRef.current.isConnected) {
        triggerRef.current.focus({ preventScroll: true })
      }
    }
  }, [isActive, confirmIsolate, requestClose])

  if (!renderedIncident || typeof document === 'undefined') return null

  const active = incident || renderedIncident
  const riskMeta = INCIDENT_RISK_META[active.risk] || INCIDENT_RISK_META.Medium
  const statusMeta = INCIDENT_STATUS_META[active.status] || INCIDENT_STATUS_META.Open
  const isDevicePresent = Boolean(device)
  const isIsolated = Boolean(device?.isolated)
  const timeline = [...(active.timeline || [])].sort((a, b) => a.timestampMs - b.timestampMs)

  return createPortal(
    <div
      className={`dev-drawer-backdrop ${isClosing ? 'dev-drawer-backdrop--closing' : ''}`.trim()}
      onClick={requestClose}
      role="presentation"
    >
      <aside
        ref={drawerRef}
        className={`dev-drawer inc-drawer ${isClosing ? 'dev-drawer--closing' : ''}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="inc-drawer-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="dev-drawer__header">
          <div className="dev-drawer__header-info">
            <div className="dev-drawer__meta-row">
              <span className="dev-card__id">{active.incidentId}</span>
              <span className="dev-drawer__sim-pill">
                {active.isBackendAlert ? 'Backend Alert' : 'Simulated Detection'}
              </span>
            </div>
            <h2 id="inc-drawer-title" className="dev-drawer__title">
              {active.title}
            </h2>
            <div className="dev-drawer__header-status">
              <span
                className="inc-badge"
                style={{
                  color: riskMeta.color,
                  backgroundColor: riskMeta.softBg,
                  borderColor: riskMeta.border,
                }}
              >
                {riskMeta.label} Risk
              </span>
              <span
                className="inc-badge"
                style={{
                  color: statusMeta.color,
                  backgroundColor: statusMeta.softBg,
                  borderColor: statusMeta.border,
                }}
              >
                {statusMeta.label}
              </span>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            className="dev-drawer__close"
            onClick={requestClose}
            aria-label="Close incident investigation drawer"
          >
            <svg viewBox="0 0 18 18" width="16" height="16" fill="none" aria-hidden="true">
              <path
                d="M4.5 4.5L13.5 13.5M13.5 4.5L4.5 13.5"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>

        <div className="dev-drawer__body">
          {/* Affected Device & Timestamp */}
          <div className="inc-meta-card">
            <div className="inc-meta-item">
              <span className="inc-meta-label">Affected Device</span>
              <strong>
                {active.deviceName} ({active.deviceCode})
              </strong>
              {!isDevicePresent && (
                <span className="inc-removed-tag">Removed from network</span>
              )}
              {isDevicePresent && isIsolated && (
                <span className="inc-isolated-tag">Network Isolated</span>
              )}
            </div>
            <div className="inc-meta-item">
              <span className="inc-meta-label">Detection Time</span>
              <strong>{formatFullTimestamp(active.timestampMs)}</strong>
            </div>
          </div>

          <div className="inc-block">
            <span className="inc-block__label">Incident Description</span>
            <p className="inc-block__text">{active.description}</p>
          </div>

          <div className="inc-block">
            <span className="inc-block__label">Why This Activity Was Flagged</span>
            <p className="inc-block__text">{active.flaggedReason}</p>
          </div>

          {/* Expected vs Observed (demo) OR Detection Metadata (backend) */}
          {active.isBackendAlert ? (
            <div className="inc-compare-grid">
              <div className="inc-compare-box inc-compare-box--expected">
                <span className="inc-compare-box__label">Detection Method</span>
                <p>{active.detectionMethod}</p>
              </div>
              <div className="inc-compare-box inc-compare-box--observed">
                <span className="inc-compare-box__label">Occurrence Count</span>
                <p>
                  {active.occurrenceCount} time(s) · Last seen{' '}
                  {formatFullTimestamp(active.lastSeenMs || active.timestampMs)}
                </p>
              </div>
            </div>
          ) : (
            <div className="inc-compare-grid">
              <div className="inc-compare-box inc-compare-box--expected">
                <span className="inc-compare-box__label">Expected Behaviour</span>
                <p>{active.expectedBehaviour}</p>
              </div>
              <div className="inc-compare-box inc-compare-box--observed">
                <span className="inc-compare-box__label">Observed (Simulated)</span>
                <p>{active.observedBehaviour}</p>
              </div>
            </div>
          )}

          <div className="inc-block inc-block--accent">
            <span className="inc-block__label">Suggested Response</span>
            <p className="inc-block__text">{active.recommendation}</p>
          </div>

          {/* Incident Response Actions */}
          <div className="inc-actions-box">
            <span className="inc-block__label">Incident Response Actions</span>

            <div className="inc-actions-row">
              <button
                type="button"
                className="dash-action-btn"
                disabled={active.status !== 'Open'}
                onClick={() => onAcknowledge(active.id)}
              >
                Acknowledge Alert
              </button>

              <button
                type="button"
                className="dash-action-btn dash-action-btn--success"
                disabled={active.status === 'Resolved'}
                onClick={() => onResolve(active.id)}
              >
                Mark as Resolved
              </button>
            </div>

            {isDevicePresent && (
              <div className="inc-actions-row">
                <button
                  type="button"
                  className="dash-action-btn dash-action-btn--ghost"
                  onClick={() => onViewDevice(device.id)}
                >
                  View Affected Device
                </button>

                {onIsolateDevice && onRestoreDevice && (
                  !isIsolated ? (
                    <button
                      type="button"
                      className="dash-action-btn dev-ctrl-btn--isolate"
                      onClick={() => setConfirmIsolate(true)}
                    >
                      Isolate Device
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="dash-action-btn dash-action-btn--success"
                      onClick={() => onRestoreDevice(device.id, active.id)}
                    >
                      Restore Device
                    </button>
                  )
                )}
              </div>
            )}

            {/* Confirmation prompt before isolating */}
            {confirmIsolate && isDevicePresent && !isIsolated && (
              <div className="inc-confirm-box" role="alertdialog" aria-label="Confirm device isolation">
                <p>
                  Isolate <strong>{device.name} ({device.code})</strong> from the simulated
                  network? Communication will pause until manually restored.
                </p>
                <div className="inc-actions-row">
                  <button
                    type="button"
                    className="dash-action-btn dash-action-btn--ghost"
                    onClick={() => setConfirmIsolate(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="dash-modal__danger-btn inc-confirm-btn"
                    onClick={() => {
                      onIsolateDevice(device.id, active.id)
                      setConfirmIsolate(false)
                    }}
                  >
                    Confirm Isolation
                  </button>
                </div>
              </div>
            )}

            <p className="dev-controls__note">
              Device health, network isolation, and incident resolution are tracked independently.
            </p>
          </div>

          {/* Chronological Incident Timeline */}
          <div className="inc-timeline-box">
            <h3 className="dev-drawer__section-title">Incident Timeline</h3>
            <ol className="inc-timeline">
              {timeline.map((step) => (
                <li key={step.id} className="inc-timeline__item">
                  <span className="inc-timeline__dot" aria-hidden="true" />
                  <div className="inc-timeline__content">
                    <div className="inc-timeline__top">
                      <strong>{step.action}</strong>
                      <span>{formatFullTimestamp(step.timestampMs)}</span>
                    </div>
                    <p>{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </aside>
    </div>,
    document.body,
  )
}

export default IncidentDetailsDrawer
