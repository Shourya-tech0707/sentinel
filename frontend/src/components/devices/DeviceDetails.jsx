import { useCallback, useEffect, useRef, useState } from 'react'
import VirtualReading from './VirtualReading.jsx'
import { createPortal } from 'react-dom'
import {
  INCIDENT_RISK_META,
  INCIDENT_STATUS_META,
} from '../../data/dashboardData.js'
import {
  getDeviceArtworkId,
  HEALTH_META,
  ISOLATION_META,
  OPERATIONAL_META,
  RISK_META,
} from '../../data/simulatedDevices.js'
import {
  formatDeviceReadings,
  formatDetectionMeta,
  getDeviceLatestTelemetry,
  getDeviceTelemetryHistory,
  getDeviceTelemetrySummary,
} from '../../services/telemetryService.js'
import { DeviceArtwork } from '../IoTDevice.jsx'
import DeviceActivityChart from './DeviceActivityChart.jsx'
import DeviceControls from './DeviceControls.jsx'
import DeviceStatusBadge from './DeviceStatusBadge.jsx'

const CLOSE_DURATION_MS = 260

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function getChartColor(device) {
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

function formatTimestampShort(iso) {
  if (!iso) return '—'
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return '—'
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function DeviceDetails({
  device,
  actions,
  onClose,
  relatedIncidents = [],
  onSelectIncident,
  onUnauthorized,
}) {
  const [renderedDevice, setRenderedDevice] = useState(device)
  const [isClosing, setIsClosing] = useState(false)
  const [telemetryState, setTelemetryState] = useState({
    deviceId: null,
    latest: null,
    summary: null,
    history: [],
    loading: false,
    error: '',
  })

  const drawerRef = useRef(null)
  const closeBtnRef = useRef(null)
  const triggerRef = useRef(null)
  const savedScrollYRef = useRef(0)
  const openedPathRef = useRef('')
  const closeTimerRef = useRef(null)
  const wasOpenRef = useRef(false)

  // Keep renderedDevice synced while open so live simulation updates reflect immediately,
  // and preserve it during the smooth closing animation.
  useEffect(() => {
    if (device) {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      setRenderedDevice(device)
      setIsClosing(false)
      return undefined
    }

    if (!renderedDevice) return undefined

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setRenderedDevice(null)
      setIsClosing(false)
      return undefined
    }

    setIsClosing(true)
    closeTimerRef.current = window.setTimeout(() => {
      setRenderedDevice(null)
      setIsClosing(false)
      closeTimerRef.current = null
    }, CLOSE_DURATION_MS)

    return () => {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
    }
  }, [device])

  const activeBackendDeviceId = device?.isBackendDevice ? device.id : null

  // Fetch live telemetry, summary, and recent history for opened backend devices.
  // Polls every 5s only while drawer is open and tab is visible; aborts on close/unmount.
  useEffect(() => {
    if (!activeBackendDeviceId) return undefined

    let cancelled = false
    let activeController = null
    let inFlight = false

    const loadTelemetry = async (isBackground = false) => {
      if (inFlight) return
      inFlight = true
      const controller = new AbortController()
      activeController = controller
      try {
        const [latest, summaryRes, historyRes] = await Promise.all([
          getDeviceLatestTelemetry(activeBackendDeviceId, { signal: controller.signal }),
          getDeviceTelemetrySummary(activeBackendDeviceId, { signal: controller.signal }),
          getDeviceTelemetryHistory(
            activeBackendDeviceId,
            { limit: 15, offset: 0 },
            { signal: controller.signal },
          ),
        ])
        if (cancelled) return
        setTelemetryState({
          deviceId: activeBackendDeviceId,
          latest,
          summary: summaryRes,
          history: Array.isArray(historyRes?.items) ? historyRes.items : [],
          loading: false,
          error: '',
        })
      } catch (err) {
        if (cancelled || err?.code === 'ABORTED') return
        if (err?.status === 401) {
          onUnauthorized?.()
          return
        }
        setTelemetryState((prev) => ({
          deviceId: activeBackendDeviceId,
          latest: prev.deviceId === activeBackendDeviceId ? prev.latest : null,
          summary: prev.deviceId === activeBackendDeviceId ? prev.summary : null,
          history: prev.deviceId === activeBackendDeviceId ? prev.history : [],
          loading: false,
          error: err?.message || 'Unable to load device telemetry right now.',
        }))
      } finally {
        inFlight = false
        if (!cancelled && isBackground) {
          // Keeps loading state unchanged during background refresh
        }
      }
    }

    loadTelemetry(false)

    const timerId = window.setInterval(() => {
      if (!document.hidden) loadTelemetry(true)
    }, 5000)

    const onVisibility = () => {
      if (!document.hidden) loadTelemetry(true)
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelled = true
      window.clearInterval(timerId)
      document.removeEventListener('visibilitychange', onVisibility)
      if (activeController) activeController.abort()
    }
  }, [activeBackendDeviceId, onUnauthorized])

  const isTelemetryForActive =
    Boolean(activeBackendDeviceId) && telemetryState.deviceId === activeBackendDeviceId
  const latestTelemetry = isTelemetryForActive ? telemetryState.latest : null
  const telemetrySummary = isTelemetryForActive ? telemetryState.summary : null
  const telemetryHistory = isTelemetryForActive ? telemetryState.history : []
  const telemetryError = isTelemetryForActive ? telemetryState.error : ''
  const telemetryLoading = Boolean(activeBackendDeviceId) && !isTelemetryForActive

  const requestClose = useCallback(() => {
    if (isClosing) return
    onClose()
  }, [isClosing, onClose])

  // Lock background scroll (preserving exact viewport position) & manage focus
  const isActive = Boolean(device)

  useEffect(() => {
    if (!isActive) return undefined

    wasOpenRef.current = true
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
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`
    }

    // Move focus into the drawer without scrolling the background page
    const focusTimer = window.setTimeout(() => {
      if (closeBtnRef.current) {
        closeBtnRef.current.focus({ preventScroll: true })
      } else if (drawerRef.current) {
        drawerRef.current.focus({ preventScroll: true })
      }
    }, 0)

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        requestClose()
        return
      }

      if (event.key !== 'Tab' || !drawerRef.current) return

      const focusables = Array.from(
        drawerRef.current.querySelectorAll(FOCUSABLE_SELECTOR),
      ).filter((el) => el.offsetParent !== null)

      if (focusables.length === 0) {
        event.preventDefault()
        drawerRef.current.focus({ preventScroll: true })
        return
      }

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

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleKeyDown)

      // Restore scrolling and exact original scroll position
      body.style.overflow = prevBodyOverflow
      html.style.overflow = prevHtmlOverflow
      body.style.paddingRight = prevPaddingRight

      if (
        window.location.pathname === openedPathRef.current &&
        window.scrollY !== savedScrollYRef.current
      ) {
        window.scrollTo({ top: savedScrollYRef.current, behavior: 'auto' })
      }

      // Restore focus to the original Explore Device button if still mounted
      if (wasOpenRef.current && triggerRef.current && triggerRef.current.isConnected) {
        triggerRef.current.focus({ preventScroll: true })
      }
      wasOpenRef.current = false
    }
  }, [isActive, requestClose])

  if (!renderedDevice || typeof document === 'undefined') return null

  const activeDevice = device || renderedDevice
  const opMeta = OPERATIONAL_META[activeDevice.operationalStatus] || OPERATIONAL_META.online
  const healthMeta = HEALTH_META[activeDevice.health] || HEALTH_META.healthy
  const riskMeta = RISK_META[activeDevice.securityRisk] || RISK_META.low
  const accent = getChartColor(activeDevice)
  const artworkId = getDeviceArtworkId(activeDevice)
  const networkMeta = activeDevice.isolated
    ? ISOLATION_META.isolated
    : ISOLATION_META.connected

  return createPortal(
    <div
      className={`dev-drawer-backdrop ${isClosing ? 'dev-drawer-backdrop--closing' : ''}`.trim()}
      onClick={requestClose}
      role="presentation"
    >
      <aside
        ref={drawerRef}
        className={`dev-drawer ${isClosing ? 'dev-drawer--closing' : ''}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dev-drawer-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="dev-drawer__header">
          <div className="dev-drawer__header-info">
            <div className="dev-drawer__meta-row">
              <span className="dev-card__id">{activeDevice.code}</span>
              <span className="dev-drawer__sim-pill">
                {activeDevice.isBackendDevice ? 'Account Device' : 'Simulated'}
              </span>
            </div>
            <h2 id="dev-drawer-title" className="dev-drawer__title">
              {activeDevice.name}
            </h2>
            <div className="dev-drawer__header-status">
              <DeviceStatusBadge meta={opMeta} variant={activeDevice.operationalStatus} />
              <span className="dev-drawer__sub">
                {activeDevice.type} · {activeDevice.zone}
              </span>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            className="dev-drawer__close"
            onClick={requestClose}
            aria-label="Close device details"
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
          {/* Isometric Illustration + Separate Status Properties */}
          <div className="dev-drawer__hero">
            <div className="dev-drawer__art">
              <svg viewBox="0 0 132 118" fill="none" aria-hidden="true">
                <DeviceArtwork deviceId={artworkId} accent={accent} />
              </svg>
            </div>
            <div className="dev-drawer__state-stack">
              <DeviceStatusBadge
                meta={opMeta}
                variant={activeDevice.operationalStatus}
                prefix="Status"
              />
              <DeviceStatusBadge meta={healthMeta} variant={activeDevice.health} prefix="Health" />
              <DeviceStatusBadge meta={riskMeta} variant={activeDevice.securityRisk} />
              <DeviceStatusBadge
                meta={networkMeta}
                variant={activeDevice.isolated ? 'warning' : 'online'}
                prefix="Network"
              />
            </div>
          </div>

          <p className="dev-drawer__desc">{activeDevice.description}</p>

          {/* Live Readings (real backend telemetry OR simulated readings) */}
          {activeDevice.isBackendDevice ? (
            <div className="b11-telemetry-section">
              {import.meta.env.VITE_ACCOUNT_ONLY === 'true' && (
                <VirtualReading key={activeDevice.id} deviceId={activeDevice.id} />
              )}
              <div className="b11-telemetry-head">
                <h3 className="dev-drawer__section-title">Latest Device Readings</h3>
                {telemetrySummary && (
                  <span className="b11-telemetry-count">
                    {telemetrySummary.total_readings} total
                  </span>
                )}
              </div>

              {telemetryError && (
                <div className="b11-inline-error" role="alert">
                  {telemetryError}
                </div>
              )}

              {telemetryLoading && !latestTelemetry ? (
                <p className="dev-controls__note">Loading latest telemetry…</p>
              ) : latestTelemetry?.has_telemetry ? (
                <>
                  <div className="dev-drawer__readings b11-readings-grid">
                    {formatDeviceReadings(
                      activeDevice.deviceType || activeDevice.type,
                      latestTelemetry.readings,
                    ).map((reading) => (
                      <div key={reading.key} className="dev-reading dev-reading--drawer">
                        <span className="dev-reading__label">{reading.label}</span>
                        <span className="dev-reading__value">{reading.value}</span>
                      </div>
                    ))}
                  </div>
                  <p className="dev-controls__note">
                    Received: {formatTimestampShort(latestTelemetry.received_at)} · Seq #
                    {latestTelemetry.sequence_number}
                  </p>

                  {/* B9.1 AI Anomaly Detection Card */}
                  {(() => {
                    const detMeta = formatDetectionMeta(latestTelemetry.detection)
                    return (
                      <div
                        className="b11-detection-card"
                        style={{ '--det-color': detMeta.color }}
                      >
                        <div className="b11-detection-card__top">
                          <span className="b11-detection-card__label">AI Anomaly Analysis</span>
                          <span
                            className="b11-det-pill"
                            style={{
                              color: detMeta.color,
                              backgroundColor: detMeta.softBg,
                              borderColor: detMeta.border,
                            }}
                          >
                            {detMeta.label}
                          </span>
                        </div>
                        <p className="b11-detection-card__explain">{detMeta.explanation}</p>
                        <div className="b11-detection-card__meta">
                          <span>Method: <strong>{detMeta.methodLabel}</strong></span>
                          <span>Risk: <strong>{activeDevice.securityRisk}</strong></span>
                        </div>
                        {detMeta.triggeredRulesLabel && (
                          <p className="b11-detection-card__rules">
                            {detMeta.triggeredRulesLabel}
                          </p>
                        )}
                        <details className="b11-tech-details">
                          <summary>Technical details</summary>
                          <div className="b11-tech-details__grid">
                            <span>
                              Anomaly score:{' '}
                              <strong>
                                {detMeta.anomalyScore !== null
                                  ? detMeta.anomalyScore.toFixed(4)
                                  : 'Unavailable'}
                              </strong>
                            </span>
                            <span>
                              Model version:{' '}
                              <strong>{detMeta.modelVersion || 'Unavailable'}</strong>
                            </span>
                            <span>
                              Evaluated:{' '}
                              <strong>{formatTimestampShort(detMeta.evaluatedAt)}</strong>
                            </span>
                            <span className="b11-tech-details__note">
                              ML anomaly scores (Isolation Forest / One-Class SVM) are relative
                              outlier measurements, not probability percentages.
                            </span>
                          </div>
                        </details>
                      </div>
                    )
                  })()}
                </>
              ) : (
                <div className="b11-waiting-box">
                  <strong>Waiting for first device reading.</strong>
                  <p>
                    Once this device sends telemetry via MQTT (every{' '}
                    {activeDevice.reportingInterval}s), readings and AI analysis appear here.
                  </p>
                </div>
              )}

              {/* Recent Reading History */}
              {telemetryHistory.length > 0 && (
                <div className="b11-history-block">
                  <h3 className="dev-drawer__section-title">Recent Reading History</h3>
                  <ul className="dev-event-list">
                    {telemetryHistory.map((item) => {
                      const detMeta = formatDetectionMeta(item.detection)
                      const previewReadings = formatDeviceReadings(
                        item.device_type,
                        item.readings,
                      )
                        .slice(0, 3)
                        .map((r) => `${r.label}: ${r.value}`)
                        .join(' · ')
                      const tone =
                        detMeta.statusKey === 'unusual'
                          ? 'warning'
                          : detMeta.statusKey === 'normal'
                            ? 'normal'
                            : 'offline'
                      return (
                        <li
                          key={item.event_id}
                          className={`dev-event-item dev-event-item--${tone}`}
                        >
                          <div className="dev-event-item__top">
                            <span className="dev-event-item__title">
                              Seq #{item.sequence_number} · {detMeta.label}
                            </span>
                            <span className="dev-event-item__time">
                              {formatTimestampShort(item.received_at)}
                            </span>
                          </div>
                          <p className="dev-event-item__detail">{previewReadings}</p>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="dev-drawer__readings">
              {activeDevice.readings.map((reading) => (
                <div
                  key={reading.key}
                  className={`dev-reading dev-reading--drawer ${
                    reading.abnormal ? 'dev-reading--abnormal' : ''
                  }`.trim()}
                >
                  <span className="dev-reading__label">{reading.label}</span>
                  <span className="dev-reading__value">{reading.value}</span>
                </div>
              ))}
            </div>
          )}

          {/* Animated SVG Activity Graph (demo mode only; backend uses telemetry history above) */}
          {!activeDevice.isBackendDevice &&
            activeDevice.activity &&
            activeDevice.activity.length > 0 && (
              <DeviceActivityChart
                series={activeDevice.activity}
                color={accent}
                isOffline={activeDevice.operationalStatus === 'offline'}
              />
            )}

          {/* Interactive Simulation Controls (demo mode) or Device Info (backend mode) */}
          {!activeDevice.isBackendDevice && (
            <DeviceControls device={activeDevice} actions={actions} />
          )}

          {/* Related Security Incidents (shown when provided, e.g. inside Dashboard) */}
          {relatedIncidents.length > 0 && (() => {
            const canInvestigate = typeof onSelectIncident === 'function'
            const unresolvedIncidents = relatedIncidents.filter(
              (inc) => inc.status !== 'Resolved',
            )
            const unresolvedCount = unresolvedIncidents.length
            const hasOpenIncident = unresolvedIncidents.some(
              (inc) => inc.status === 'Open',
            )
            const countClass =
              unresolvedCount === 0
                ? 'dev-drawer__incidents-count dev-drawer__incidents-count--clear'
                : hasOpenIncident
                  ? 'dev-drawer__incidents-count'
                  : 'dev-drawer__incidents-count dev-drawer__incidents-count--ack'

            return (
              <div className="dev-drawer__incidents">
                <div className="dev-drawer__incidents-head">
                  <h3 className="dev-drawer__section-title">Related Security Incidents</h3>
                  <span className={countClass}>{unresolvedCount} unresolved</span>
                </div>
                <ul className="dev-incident-list">
                  {relatedIncidents.map((inc) => {
                    const incRisk = INCIDENT_RISK_META[inc.risk] || INCIDENT_RISK_META.Low
                    const incStatus =
                      INCIDENT_STATUS_META[inc.status] || INCIDENT_STATUS_META.Open
                    const riskKey = String(inc.risk || 'low').toLowerCase()
                    const statusKey = String(inc.status || 'open').toLowerCase()
                    const cardContent = (
                      <>
                        <div className="dev-incident-item__top">
                          <span className="dev-incident-item__code">{inc.incidentId}</span>
                          <div className="dev-incident-item__badges">
                            <span
                              className={`dev-incident-item__risk dev-incident-item__risk--${riskKey}`}
                              style={{
                                color: incRisk.color,
                                background: incRisk.softBg,
                                borderColor: incRisk.border,
                              }}
                            >
                              {incRisk.label}
                            </span>
                            <span
                              className={`dev-incident-item__status dev-incident-item__status--${statusKey}`}
                              style={{
                                color: incStatus.color,
                                background: incStatus.softBg,
                                borderColor: incStatus.border,
                              }}
                            >
                              {incStatus.label}
                            </span>
                          </div>
                        </div>
                        <span className="dev-incident-item__title">{inc.title}</span>
                        {canInvestigate && (
                          <span className="dev-incident-item__hint">
                            <span>Investigate Incident</span>
                            <span className="dev-incident-item__arrow" aria-hidden="true">
                              →
                            </span>
                          </span>
                        )}
                      </>
                    )

                    return (
                      <li key={inc.id} className="dev-incident-item">
                        {canInvestigate ? (
                          <button
                            type="button"
                            className={`dev-incident-item__btn dev-incident-item__btn--${riskKey}`}
                            style={{ '--inc-accent': incRisk.color }}
                            onClick={() => onSelectIncident(inc.id)}
                          >
                            {cardContent}
                          </button>
                        ) : (
                          <div
                            className={`dev-incident-item__btn dev-incident-item__btn--static dev-incident-item__btn--${riskKey}`}
                            style={{ '--inc-accent': incRisk.color }}
                          >
                            {cardContent}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })()}

          {/* Recent Device Events */}
          <div className="dev-drawer__events">
            <h3 className="dev-drawer__section-title">
              {activeDevice.isBackendDevice ? 'Device History' : 'Recent Simulated Events'}
            </h3>
            <ul className="dev-event-list">
              {activeDevice.events.map((evt) => (
                <li key={evt.id} className={`dev-event-item dev-event-item--${evt.tone}`}>
                  <div className="dev-event-item__top">
                    <span className="dev-event-item__title">{evt.title}</span>
                    <span className="dev-event-item__time">{evt.time}</span>
                  </div>
                  <p className="dev-event-item__detail">{evt.detail}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </aside>
    </div>,
    document.body,
  )
}

export default DeviceDetails
