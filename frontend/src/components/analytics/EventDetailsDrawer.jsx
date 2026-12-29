import { useCallback, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { EVENT_CATEGORY_META } from '../../data/analyticsHelpers.js'
import {
  formatFullTimestamp,
  INCIDENT_RISK_META,
  INCIDENT_STATUS_META,
} from '../../data/dashboardData.js'

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

/*
  Reusable viewport-fixed drawer (Milestone 07.1 pattern) for inspecting:
  - mode: 'event'     → single activity record details
  - mode: 'spike'     → list of events from a clicked chart bucket
  - mode: 'incidents' → matching security incidents (donut segment / affected device)
*/
function EventDetailsDrawer({ payload, onClose, onInvestigateIncident }) {
  const drawerRef = useRef(null)
  const closeBtnRef = useRef(null)
  const triggerRef = useRef(null)
  const savedScrollYRef = useRef(0)

  const requestClose = useCallback(() => {
    onClose?.()
  }, [onClose])

  const isOpen = Boolean(payload)

  useEffect(() => {
    if (!isOpen) return undefined

    savedScrollYRef.current = window.scrollY
    triggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    const body = document.body
    const prevOverflow = body.style.overflow
    body.style.overflow = 'hidden'

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus({ preventScroll: true })
    }, 0)

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        requestClose()
        return
      }
      if (event.key !== 'Tab' || !drawerRef.current) return
      const focusables = Array.from(
        drawerRef.current.querySelectorAll(FOCUSABLE_SELECTOR),
      ).filter((el) => el.offsetParent !== null)
      if (focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus({ preventScroll: true })
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus({ preventScroll: true })
      }
    }

    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKeyDown)
      body.style.overflow = prevOverflow
      if (triggerRef.current && triggerRef.current.isConnected) {
        triggerRef.current.focus({ preventScroll: true })
      }
    }
  }, [isOpen, requestClose])

  if (!payload || typeof document === 'undefined') return null

  return createPortal(
    <div className="dev-drawer-backdrop" onClick={requestClose} role="presentation">
      <aside
        ref={drawerRef}
        className="dev-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="anl-drawer-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="dev-drawer__header">
          <div className="dev-drawer__header-info">
            <div className="dev-drawer__meta-row">
              <span className="dev-card__id">{payload.kicker || 'ANALYTICS'}</span>
              <span className="dev-drawer__sim-pill">Simulated</span>
            </div>
            <h2 id="anl-drawer-title" className="dev-drawer__title">
              {payload.title}
            </h2>
            {payload.subtitle && <p className="dev-drawer__sub">{payload.subtitle}</p>}
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            className="dev-drawer__close"
            onClick={requestClose}
            aria-label="Close analytics details"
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
          {payload.mode === 'event' && payload.event && (
            <div className="anl-detail-stack">
              <div className="anl-detail-grid">
                <div>
                  <span className="anl-detail-label">Timestamp</span>
                  <strong>{formatFullTimestamp(payload.event.timestampMs)}</strong>
                </div>
                <div>
                  <span className="anl-detail-label">Device</span>
                  <strong>
                    {payload.event.deviceName} ({payload.event.deviceCode})
                  </strong>
                </div>
                <div>
                  <span className="anl-detail-label">Device Type</span>
                  <strong>{payload.event.deviceType}</strong>
                </div>
                <div>
                  <span className="anl-detail-label">Location</span>
                  <strong>{payload.event.zone}</strong>
                </div>
                <div>
                  <span className="anl-detail-label">Category</span>
                  <strong>
                    {EVENT_CATEGORY_META[payload.event.category]?.label || payload.event.category}
                  </strong>
                </div>
                <div>
                  <span className="anl-detail-label">Record Source</span>
                  <strong>
                    {payload.event.isSample ? 'Sample History (Demo)' : 'User Simulation'}
                  </strong>
                </div>
              </div>

              <div className="anl-detail-box">
                <span className="anl-detail-label">Description</span>
                <p>{payload.event.description}</p>
              </div>

              {(payload.event.risk || payload.event.incidentStatus) && (
                <div className="anl-detail-badges">
                  {payload.event.risk && (
                    <span
                      className="anl-risk-badge"
                      style={{
                        color: INCIDENT_RISK_META[payload.event.risk]?.color,
                        background: INCIDENT_RISK_META[payload.event.risk]?.softBg,
                        borderColor: INCIDENT_RISK_META[payload.event.risk]?.border,
                      }}
                    >
                      Risk: {payload.event.risk}
                    </span>
                  )}
                  {payload.event.incidentStatus && (
                    <span
                      className="anl-status-badge"
                      style={{
                        color: INCIDENT_STATUS_META[payload.event.incidentStatus]?.color,
                        background: INCIDENT_STATUS_META[payload.event.incidentStatus]?.softBg,
                        borderColor: INCIDENT_STATUS_META[payload.event.incidentStatus]?.border,
                      }}
                    >
                      Status: {payload.event.incidentStatus}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {payload.mode === 'spike' && (
            <ul className="anl-drawer-list">
              {(payload.events || []).map((evt) => {
                const cat = EVENT_CATEGORY_META[evt.category] || EVENT_CATEGORY_META.telemetry
                return (
                  <li key={evt.id} className="anl-drawer-item">
                    <div className="anl-drawer-item__top">
                      <span
                        className="anl-cat-badge"
                        style={{ color: cat.color, background: cat.bg }}
                      >
                        {cat.label}
                      </span>
                      <span className="anl-drawer-item__time">
                        {formatFullTimestamp(evt.timestampMs)}
                      </span>
                    </div>
                    <strong>
                      {evt.deviceName} ({evt.deviceCode})
                    </strong>
                    <p>{evt.description}</p>
                  </li>
                )
              })}
            </ul>
          )}

          {payload.mode === 'incidents' && (
            <ul className="anl-drawer-list">
              {(payload.incidents || []).length === 0 ? (
                <li className="anl-empty">No matching security incidents.</li>
              ) : (
                payload.incidents.map((inc) => {
                  const riskMeta = INCIDENT_RISK_META[inc.risk] || INCIDENT_RISK_META.Low
                  const statusMeta = INCIDENT_STATUS_META[inc.status] || INCIDENT_STATUS_META.Open
                  return (
                    <li key={inc.id} className="anl-drawer-item">
                      <div className="anl-drawer-item__top">
                        <span className="dev-card__id">{inc.incidentId}</span>
                        <span
                          className="anl-risk-badge"
                          style={{
                            color: riskMeta.color,
                            background: riskMeta.softBg,
                            borderColor: riskMeta.border,
                          }}
                        >
                          {riskMeta.label}
                        </span>
                        <span
                          className="anl-status-badge"
                          style={{
                            color: statusMeta.color,
                            background: statusMeta.softBg,
                            borderColor: statusMeta.border,
                          }}
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                      <strong>{inc.title}</strong>
                      <p>
                        {inc.deviceName} ({inc.deviceCode}) · {formatFullTimestamp(inc.timestampMs)}
                      </p>
                      {onInvestigateIncident && (
                        <button
                          type="button"
                          className="anl-drawer-link-btn"
                          onClick={() => onInvestigateIncident(inc.id)}
                        >
                          Investigate Incident →
                        </button>
                      )}
                    </li>
                  )
                })
              )}
            </ul>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  )
}

export default EventDetailsDrawer