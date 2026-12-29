import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import IntroControls from '../components/IntroControls.jsx'
import IoTDevice from '../components/IoTDevice.jsx'
import NetworkConnection from '../components/NetworkConnection.jsx'
import SentinelHub from '../components/SentinelHub.jsx'
import SentinelLogo from '../components/SentinelLogo.jsx'
import SentinelNotification from '../components/SentinelNotification.jsx'
import {
  INTRO_TIMELINE,
  MONITOR_ROWS,
  SENTINEL_NOTIFICATION,
  SIMULATED_DEVICES,
  STATUS_META,
} from '../data/simulatedDevices.js'
import '../styles/intro.css'

const WAVE_COLORS = {
  idle: '#60A5FA',
  connecting: '#0066FF',
  startup: '#0066FF',
  normal: '#10B981',
  warning: '#F59E0B',
  offline: '#64748B',
  alert: '#EF4444',
}

/*
  Compute a discrete milestone key so React only re-renders when a visible
  stage or device event changes — never on every animation frame.
*/
function getMilestoneSnapshot(elapsedMs) {
  const revealedIds = SIMULATED_DEVICES.filter((d) => elapsedMs >= d.revealAtMs)
    .map((d) => d.id)
    .join(',')
  const activeEventIds = SIMULATED_DEVICES.filter((d) => elapsedMs >= d.eventAtMs)
    .map((d) => d.id)
    .join(',')

  const pulsesActive = elapsedMs >= INTRO_TIMELINE.pulsesStartMs
  const highlightActive = elapsedMs >= INTRO_TIMELINE.highlightStartMs
  const showNotification = elapsedMs >= INTRO_TIMELINE.notificationAtMs
  const showEnter = elapsedMs >= INTRO_TIMELINE.enterButtonAtMs
  const isComplete = elapsedMs >= INTRO_TIMELINE.totalDurationMs

  let phase = 'init'
  if (showEnter) phase = 'ready'
  else if (elapsedMs >= INTRO_TIMELINE.eventsStartMs) phase = 'events'
  else if (pulsesActive) phase = 'monitor'
  else if (elapsedMs >= INTRO_TIMELINE.connectStartMs) phase = 'connect'

  return {
    phase,
    revealedIds,
    activeEventIds,
    pulsesActive,
    highlightActive,
    showNotification,
    showEnter,
    isComplete,
    key: [
      phase,
      revealedIds,
      activeEventIds,
      pulsesActive ? 1 : 0,
      highlightActive ? 1 : 0,
      showNotification ? 1 : 0,
      showEnter ? 1 : 0,
      isComplete ? 1 : 0,
    ].join('|'),
  }
}

function getDeviceStatus(device, revealedSet, activeEventSet, pulsesActive) {
  if (activeEventSet.has(device.id)) return device.eventStatus
  if (pulsesActive && revealedSet.has(device.id)) return device.activeStatus
  return 'idle'
}

function getDeviceEventText(device, status, isConnected) {
  if (status === device.eventStatus && status !== 'idle') return device.eventSummary.event
  if (status === 'normal') return device.eventSummary.normal
  if (isConnected) return device.eventSummary.connecting
  return 'Standing by for network link.'
}

function IntroPage({ onComplete, onReplay }) {
  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  )

  const [snapshot, setSnapshot] = useState(() =>
    getMilestoneSnapshot(reducedMotion ? INTRO_TIMELINE.totalDurationMs : 0),
  )
  const [isPaused, setIsPaused] = useState(false)
  const [isExiting, setIsExiting] = useState(false)
  const [selectedDeviceId, setSelectedDeviceId] = useState(null)

  const elapsedMsRef = useRef(reducedMotion ? INTRO_TIMELINE.totalDurationMs : 0)
  const progressFillRef = useRef(null)
  const stageRef = useRef(null)
  const exitTimerRef = useRef(null)
  const snapshotKeyRef = useRef(snapshot.key)

  const revealedSet = useMemo(
    () => new Set(snapshot.revealedIds ? snapshot.revealedIds.split(',') : []),
    [snapshot.revealedIds],
  )

  const activeEventSet = useMemo(
    () => new Set(snapshot.activeEventIds ? snapshot.activeEventIds.split(',') : []),
    [snapshot.activeEventIds],
  )

  const selectedDevice = useMemo(
    () => SIMULATED_DEVICES.find((d) => d.id === selectedDeviceId) || null,
    [selectedDeviceId],
  )

  const hasAlert = snapshot.showNotification || activeEventSet.has('temperature-sensor')

  // Sync initial progress bar width cleanly on mount
  useEffect(() => {
    if (progressFillRef.current) {
      const ratio = Math.min(1, elapsedMsRef.current / INTRO_TIMELINE.totalDurationMs)
      progressFillRef.current.style.transform = `scaleX(${ratio})`
    }
  }, [])

  // Smooth 6-second playback runner (updates progress directly on DOM node)
  useEffect(() => {
    if (reducedMotion || isPaused || isExiting || snapshot.isComplete) return undefined

    let frameId = null
    let lastTimestamp = null
    let tabHidden = document.hidden

    const handleVisibility = () => {
      tabHidden = document.hidden
      if (!tabHidden) lastTimestamp = null
    }

    document.addEventListener('visibilitychange', handleVisibility)

    const tick = (timestamp) => {
      if (tabHidden) {
        frameId = window.requestAnimationFrame(tick)
        return
      }

      if (lastTimestamp === null) lastTimestamp = timestamp
      const deltaMs = Math.min(timestamp - lastTimestamp, 100)
      lastTimestamp = timestamp

      elapsedMsRef.current = Math.min(
        INTRO_TIMELINE.totalDurationMs,
        elapsedMsRef.current + deltaMs,
      )

      if (progressFillRef.current) {
        const ratio = elapsedMsRef.current / INTRO_TIMELINE.totalDurationMs
        progressFillRef.current.style.transform = `scaleX(${ratio})`
      }

      const next = getMilestoneSnapshot(elapsedMsRef.current)
      if (next.key !== snapshotKeyRef.current) {
        snapshotKeyRef.current = next.key
        setSnapshot(next)
      }

      if (elapsedMsRef.current < INTRO_TIMELINE.totalDurationMs) {
        frameId = window.requestAnimationFrame(tick)
      }
    }

    frameId = window.requestAnimationFrame(tick)

    return () => {
      if (frameId !== null) window.cancelAnimationFrame(frameId)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [isPaused, isExiting, snapshot.isComplete, reducedMotion])

  // Subtle mouse-based parallax on the isometric stage
  useEffect(() => {
    if (reducedMotion) return undefined

    const handlePointerMove = (event) => {
      if (event.pointerType === 'touch' || !stageRef.current) return
      const normX = (event.clientX / window.innerWidth - 0.5) * 2
      const normY = (event.clientY / window.innerHeight - 0.5) * 2
      stageRef.current.style.setProperty('--px', `${(normX * 7).toFixed(1)}px`)
      stageRef.current.style.setProperty('--py', `${(normY * 5).toFixed(1)}px`)
    }

    const handlePointerLeave = () => {
      if (!stageRef.current) return
      stageRef.current.style.setProperty('--px', '0px')
      stageRef.current.style.setProperty('--py', '0px')
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', handlePointerLeave)

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      document.documentElement.removeEventListener('pointerleave', handlePointerLeave)
    }
  }, [reducedMotion])

  // Close device info popover on Escape
  useEffect(() => {
    if (!selectedDeviceId) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setSelectedDeviceId(null)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedDeviceId])

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current)
    }
  }, [])

  const triggerExit = useCallback(() => {
    if (isExiting) return
    setIsExiting(true)
    setSelectedDeviceId(null)
    exitTimerRef.current = window.setTimeout(() => {
      onComplete()
    }, reducedMotion ? 0 : INTRO_TIMELINE.exitTransitionMs)
  }, [isExiting, onComplete, reducedMotion])

  const handleTogglePause = useCallback(() => {
    setIsPaused((prev) => !prev)
  }, [])

  const handleSelectDevice = useCallback((deviceId) => {
    setSelectedDeviceId((prev) => (prev === deviceId ? null : deviceId))
  }, [])

  const selectedStatus = selectedDevice
    ? getDeviceStatus(selectedDevice, revealedSet, activeEventSet, snapshot.pulsesActive)
    : 'idle'
  const selectedStatusMeta = STATUS_META[selectedStatus] || STATUS_META.idle

  return (
    <div
      className={`intro-page ${isPaused ? 'intro-page--paused' : ''} ${
        isExiting ? 'intro-page--exiting' : ''
      }`.trim()}
    >
      {/* Top Brand Header + Skip Intro */}
      <header className="intro-header">
        <div className="intro-brand">
          <SentinelLogo size={38} animated />
          <div className="intro-brand__text">
            <div className="intro-brand__title-row">
              <span className="intro-brand__wordmark">SENTINEL</span>
              <span className="intro-sim-badge">
                <span className="intro-sim-badge__dot" aria-hidden="true" />
                Simulated Demo
              </span>
            </div>
            <span className="intro-brand__tagline">Monitor. Detect. Alert. Protect.</span>
          </div>
        </div>

        <button type="button" className="intro-skip-btn" onClick={triggerExit}>
          <span>Skip Intro</span>
          <svg viewBox="0 0 16 16" fill="none" width="14" height="14" aria-hidden="true">
            <path
              d="M3.5 3.5L8.5 8L3.5 12.5M9.5 3.5V12.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </header>

      {/* Three-Panel Asymmetric Bento Grid */}
      <main className="bento-grid" aria-label="SENTINEL interactive IoT overview">
        {/* Panel 1: CONNECTED WORLD (~60% width) */}
        <section className="bento-panel bento-panel--network" aria-labelledby="panel-world-title">
          <div className="bento-panel__header">
            <div>
              <h1 id="panel-world-title" className="bento-panel__eyebrow">
                Connected World
              </h1>
              <p className="bento-panel__subtitle">
                Centralized hub protecting your isometric IoT network
              </p>
            </div>
            <span className="bento-panel__pill">
              {revealedSet.size} / {SIMULATED_DEVICES.length} Linked
            </span>
          </div>

          <div className="bento-stage-wrap">
            {/* Desktop / Tablet Isometric Stage */}
            <div ref={stageRef} className="intro-stage">
              <div className="intro-iso-grid" aria-hidden="true">
                <svg viewBox="0 0 800 500" fill="none">
                  <defs>
                    <pattern id="sentinelIsoGrid" width="56" height="32" patternUnits="userSpaceOnUse">
                      <path
                        d="M 28 0 L 56 16 L 28 32 L 0 16 Z"
                        fill="none"
                        stroke="#0066FF"
                        strokeOpacity="0.14"
                        strokeWidth="0.8"
                      />
                    </pattern>
                  </defs>
                  <rect width="800" height="500" fill="url(#sentinelIsoGrid)" />
                </svg>
              </div>

              <svg
                className="intro-connections"
                viewBox="0 0 1000 620"
                preserveAspectRatio="xMidYMid meet"
                aria-hidden="true"
              >
                {SIMULATED_DEVICES.map((device) => {
                  const connected = revealedSet.has(device.id)
                  const status = getDeviceStatus(
                    device,
                    revealedSet,
                    activeEventSet,
                    snapshot.pulsesActive,
                  )
                  return (
                    <NetworkConnection
                      key={device.id}
                      device={device}
                      status={status}
                      connected={connected}
                      showPulses={snapshot.pulsesActive}
                      isSelected={selectedDeviceId === device.id}
                    />
                  )
                })}
              </svg>

              <div className="intro-hub-anchor">
                <SentinelHub phase={snapshot.phase} hasAlert={hasAlert} logoSize={74} />
              </div>

              {SIMULATED_DEVICES.map((device) => {
                const revealed = revealedSet.has(device.id)
                const status = getDeviceStatus(
                  device,
                  revealedSet,
                  activeEventSet,
                  snapshot.pulsesActive,
                )
                const highlighted = snapshot.highlightActive && device.id === 'temperature-sensor'

                return (
                  <IoTDevice
                    key={device.id}
                    device={device}
                    status={status}
                    revealed={revealed}
                    isSelected={selectedDeviceId === device.id}
                    highlighted={highlighted}
                    onSelect={handleSelectDevice}
                    layout="stage"
                  />
                )
              })}
            </div>

            {/* Mobile Responsive Device Grid */}
            <div className="intro-mobile-layout">
              <SentinelHub phase={snapshot.phase} hasAlert={hasAlert} compact logoSize={60} />

              <div className="intro-mobile-grid">
                {SIMULATED_DEVICES.map((device) => {
                  const revealed = revealedSet.has(device.id)
                  const status = getDeviceStatus(
                    device,
                    revealedSet,
                    activeEventSet,
                    snapshot.pulsesActive,
                  )
                  const highlighted = snapshot.highlightActive && device.id === 'temperature-sensor'

                  return (
                    <IoTDevice
                      key={device.id}
                      device={device}
                      status={status}
                      revealed={revealed}
                      isSelected={selectedDeviceId === device.id}
                      highlighted={highlighted}
                      onSelect={handleSelectDevice}
                      layout="grid"
                    />
                  )
                })}
              </div>
            </div>
          </div>

          <p className="bento-panel__hint">
            Click any device illustration to inspect simulated telemetry details
          </p>

          {/* Clickable Device Info Popover (independent of timeline) */}
          {selectedDevice && (
            <aside
              className="device-panel"
              role="dialog"
              aria-label={`${selectedDevice.name} simulated information`}
            >
              <div className="device-panel__header">
                <div>
                  <div className="device-panel__meta-row">
                    <span className="device-panel__id">{selectedDevice.mockId}</span>
                    <span className="device-panel__sim">Simulated</span>
                  </div>
                  <h3 className="device-panel__title">{selectedDevice.name}</h3>
                  <p className="device-panel__category">{selectedDevice.category}</p>
                </div>

                <button
                  type="button"
                  className="device-panel__close"
                  onClick={() => setSelectedDeviceId(null)}
                  aria-label="Close device information"
                >
                  <svg viewBox="0 0 16 16" fill="none" width="12" height="12" aria-hidden="true">
                    <path
                      d="M4 4L12 12M12 4L4 12"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>

              <div className="device-panel__status-line">
                <span
                  className="iot-device__status"
                  style={{
                    color: selectedStatusMeta.color,
                    backgroundColor: selectedStatusMeta.softBg,
                    borderColor: selectedStatusMeta.border,
                  }}
                >
                  <span
                    className="iot-device__status-dot"
                    style={{ backgroundColor: selectedStatusMeta.color }}
                    aria-hidden="true"
                  />
                  {selectedStatusMeta.label}
                </span>
                <span className="device-panel__zone">{selectedDevice.zone}</span>
              </div>

              <p className="device-panel__event">
                {getDeviceEventText(selectedDevice, selectedStatus, revealedSet.has(selectedDevice.id))}
              </p>
              <p className="device-panel__desc">{selectedDevice.description}</p>
            </aside>
          )}
        </section>

        {/* Panel 2: INTELLIGENT MONITORING */}
        <section className="bento-panel bento-panel--monitoring" aria-labelledby="panel-monitor-title">
          <div className="bento-panel__header">
            <div>
              <h2 id="panel-monitor-title" className="bento-panel__eyebrow">
                Intelligent Monitoring
              </h2>
              <p className="bento-panel__subtitle">Real-time simulated device waveforms</p>
            </div>
            <span className="bento-panel__pill">Simulated</span>
          </div>

          <div className="monitor-list">
            {MONITOR_ROWS.map((row) => {
              const device = SIMULATED_DEVICES.find((d) => d.id === row.deviceId)
              const hasEvent = activeEventSet.has(row.deviceId)
              const isConnected = revealedSet.has(row.deviceId)
              const stateKey = hasEvent
                ? device.eventStatus
                : isConnected
                  ? 'connecting'
                  : 'idle'

              const waveColor = WAVE_COLORS[stateKey] || WAVE_COLORS.idle
              const activityText =
                row.activity[stateKey] || row.activity.connecting || row.activity.idle
              const readingText = row.reading[stateKey] || '—'

              return (
                <div
                  key={row.deviceId}
                  className={`monitor-row monitor-row--${stateKey}`}
                >
                  <div className="monitor-row__info">
                    <span
                      className="monitor-row__dot"
                      style={{ backgroundColor: waveColor }}
                      aria-hidden="true"
                    />
                    <div className="monitor-row__text">
                      <span className="monitor-row__name">{row.label}</span>
                      <span className="monitor-row__activity">{activityText}</span>
                    </div>
                  </div>

                  <svg className="monitor-wave" viewBox="0 0 100 24" aria-hidden="true">
                    <path
                      className="monitor-wave__base"
                      d={row.wavePath}
                      stroke={waveColor}
                    />
                    <path
                      className="monitor-wave__pulse"
                      d={row.wavePath}
                      pathLength="100"
                      stroke={waveColor}
                    />
                  </svg>

                  <span className="monitor-row__reading" style={{ color: waveColor }}>
                    {readingText}
                  </span>
                </div>
              )
            })}
          </div>
        </section>

        {/* Panel 3: THREAT DETECTION */}
        <section className="bento-panel bento-panel--threat" aria-labelledby="panel-threat-title">
          <div className="bento-panel__header">
            <div>
              <h2 id="panel-threat-title" className="bento-panel__eyebrow">
                Threat Detection
              </h2>
              <p className="bento-panel__subtitle">
                AI-assisted anomaly scoring & instant alerts
              </p>
            </div>
            <span
              className={`bento-panel__pill ${
                snapshot.showNotification ? 'bento-panel__pill--alert' : ''
              }`.trim()}
            >
              {snapshot.showNotification ? '1 Alert' : 'Scanning'}
            </span>
          </div>

          <div className="threat-body">
            <div className="threat-scanner">
              <div className="threat-scanner__row">
                <span className="threat-scanner__label">Behavior Engine (Simulated)</span>
                <span
                  className={`threat-scanner__state ${
                    snapshot.showNotification ? 'threat-scanner__state--flagged' : ''
                  }`.trim()}
                >
                  {snapshot.showNotification ? 'Anomaly isolated' : 'Analyzing streams...'}
                </span>
              </div>
              <div className="threat-scanner__track" aria-hidden="true">
                <div
                  className={`threat-scanner__bar ${
                    snapshot.showNotification ? 'threat-scanner__bar--flagged' : ''
                  }`.trim()}
                />
              </div>
            </div>

            <div className="threat-slot">
              {snapshot.showNotification ? (
                <SentinelNotification
                  sender={SENTINEL_NOTIFICATION.sender}
                  time={SENTINEL_NOTIFICATION.time}
                  title={SENTINEL_NOTIFICATION.title}
                  message={SENTINEL_NOTIFICATION.message}
                  risk={SENTINEL_NOTIFICATION.risk}
                  visible={snapshot.showNotification}
                />
              ) : (
                <div className="threat-placeholder">
                  <span>Watching for abnormal telemetry patterns...</span>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Bottom Footer: Minimal Progress Bar, Pause/Resume/Replay, Enter SENTINEL */}
      <div className="intro-footer">
        <IntroControls
          isPaused={isPaused}
          isComplete={snapshot.isComplete}
          progressRef={progressFillRef}
          onTogglePause={handleTogglePause}
          onReplay={onReplay}
        />

        <div
          className={`intro-enter-wrap ${
            snapshot.showEnter ? 'intro-enter-wrap--visible' : ''
          }`.trim()}
        >
          <button
            type="button"
            className="intro-enter-btn"
            onClick={triggerExit}
            tabIndex={snapshot.showEnter ? 0 : -1}
          >
            <span>Enter SENTINEL</span>
            <svg viewBox="0 0 18 18" fill="none" width="16" height="16" aria-hidden="true">
              <path
                d="M3.75 9H14.25M10 4.75L14.25 9L10 13.25"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}

export default IntroPage
