import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  createSampleHistoryRecords,
} from '../data/analyticsHelpers.js'
import {
  createInitialAlerts,
  createInitialAnalyticsEvents,
  getNextIncidentCode,
  normalizeIncident,
} from '../data/dashboardData.js'
import { clearWorkspace, loadWorkspace, saveWorkspace } from '../data/demoProfiles.js'
import {
  getDeviceTypeTemplate,
  INITIAL_DEVICE_STATES,
  INITIAL_EVENT_LOG,
} from '../data/simulatedDevices.js'

const DEFAULT_DEVICE_TYPES = {
  'smart-camera': 'Smart Camera',
  'smart-lock': 'Smart Lock',
  'temperature-sensor': 'Temperature Sensor',
  'energy-meter': 'Smart Energy Meter',
  'industrial-sensor': 'Industrial Sensor',
}

function normalizeDevice(device) {
  const deviceType =
    device.deviceType || DEFAULT_DEVICE_TYPES[device.id] || getDeviceTypeTemplate(device.type).value
  return {
    ...device,
    deviceType,
    artworkId: device.artworkId || getDeviceTypeTemplate(deviceType).artworkId,
    reportingInterval: Number(device.reportingInterval) > 0 ? Number(device.reportingInterval) : 30,
    isolated: Boolean(device.isolated),
    readings: device.readings.map((r) => ({ ...r })),
    normalReadings: device.normalReadings.map((r) => ({ ...r })),
    offlineReadings: device.offlineReadings.map((r) => ({ ...r })),
    abnormalReadings: device.abnormalReadings.map((r) => ({ ...r })),
    activity: [...device.activity],
    events: device.events.map((e) => ({ ...e })),
  }
}

function cloneInitialDevices() {
  return INITIAL_DEVICE_STATES.map((device) => normalizeDevice(device))
}

function stabilizeDevicesOnLoad(savedDevices) {
  return savedDevices.map((raw) => {
    const device = normalizeDevice(raw)
    if (device.operationalStatus === 'shutting_down') {
      return { ...device, operationalStatus: 'offline' }
    }
    if (
      device.operationalStatus === 'starting' ||
      device.operationalStatus === 'restarting'
    ) {
      return { ...device, operationalStatus: 'online' }
    }
    return device
  })
}

function makeEventId(prefix) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`
}

function pushActivityPoint(series, value) {
  return [...series.slice(1), Math.max(2, Math.min(98, Math.round(value)))]
}

function isTransitionStatus(status) {
  return status === 'starting' || status === 'shutting_down' || status === 'restarting'
}

function getNextActivityValue(device) {
  if (device.isolated || device.operationalStatus === 'offline') return 3
  if (device.operationalStatus === 'shutting_down') return 10 + Math.random() * 8
  if (device.operationalStatus === 'starting' || device.operationalStatus === 'restarting') {
    return 24 + Math.random() * 20
  }
  if (device.securityRisk === 'high') return 72 + Math.random() * 24
  if (device.securityRisk === 'medium' || device.health === 'warning') {
    return 58 + Math.random() * 28
  }
  if (device.health === 'fault') return 18 + Math.random() * 26
  return 26 + Math.random() * 18
}

/*
  Shared React state hook managing simulated IoT devices, full CRUD registration,
  network isolation, non-overlapping lifecycle transitions, activity charts,
  security alerts, analytics events, and per-profile IndexedDB persistence.

  - Public /devices calls useDeviceSimulation() with no persistenceKey (independent).
  - Authenticated /dashboard calls useDeviceSimulation({ persistenceKey: profile.email }).
*/
export function useDeviceSimulation(options = {}) {
  const { enabled = true, persistenceKey = null } = options
  const effectiveKey = enabled ? persistenceKey : null

  const [devices, setDevices] = useState(() => (enabled ? cloneInitialDevices() : []))
  const [eventLog, setEventLog] = useState(() =>
    enabled ? INITIAL_EVENT_LOG.map((item) => ({ ...item })) : [],
  )
  const [alerts, setAlerts] = useState(() => (enabled ? createInitialAlerts() : []))
  const [analyticsEvents, setAnalyticsEvents] = useState(() =>
    enabled ? createInitialAnalyticsEvents() : [],
  )
  const [nodePositions, setNodePositions] = useState({})
  const [networkLayout, setNetworkLayout] = useState('radial')
  const [notification, setNotification] = useState(null)
  const [hydrated, setHydrated] = useState(!effectiveKey)

  const transitionTimersRef = useRef({})
  const notifTimerRef = useRef(null)
  const saveTimerRef = useRef(null)
  const lastIncidentGuardRef = useRef({ key: '', at: 0 })

  const clearAllTimers = useCallback(() => {
    Object.values(transitionTimersRef.current).forEach((id) => window.clearTimeout(id))
    transitionTimersRef.current = {}
    if (notifTimerRef.current) {
      window.clearTimeout(notifTimerRef.current)
      notifTimerRef.current = null
    }
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
  }, [])

  useEffect(() => clearAllTimers, [clearAllTimers])

  // Load saved workspace for the authenticated demo profile.
  // Completely skipped when disabled (registered account mode).
  useEffect(() => {
    if (!enabled) {
      clearAllTimers()
      setDevices([])
      setEventLog([])
      setAlerts([])
      setAnalyticsEvents([])
      setNodePositions({})
      setNotification(null)
      setHydrated(true)
      return undefined
    }

    if (!effectiveKey) {
      setHydrated(true)
      return undefined
    }

    let active = true
    setHydrated(false)

    loadWorkspace(effectiveKey)
      .catch(() => null)
      .then((saved) => {
        if (!active) return
        if (saved && Array.isArray(saved.devices)) {
          setDevices(stabilizeDevicesOnLoad(saved.devices))
          setEventLog(Array.isArray(saved.eventLog) ? saved.eventLog : [])
          setAlerts(
            Array.isArray(saved.alerts)
              ? saved.alerts.map((a, idx) => normalizeIncident(a, 1001 + idx))
              : [],
          )
          setAnalyticsEvents(
            Array.isArray(saved.analyticsEvents) ? saved.analyticsEvents : [],
          )
          setNodePositions(
            saved.nodePositions && typeof saved.nodePositions === 'object'
              ? saved.nodePositions
              : {},
          )
          setNetworkLayout(
            ['radial', 'grid', 'hierarchical'].includes(saved.networkLayout)
              ? saved.networkLayout
              : 'radial',
          )
        } else {
          setDevices(cloneInitialDevices())
          setEventLog(INITIAL_EVENT_LOG.map((item) => ({ ...item })))
          setAlerts(createInitialAlerts())
          setAnalyticsEvents(createInitialAnalyticsEvents())
          setNodePositions({})
          setNetworkLayout('radial')
        }
        setHydrated(true)
      })

    return () => {
      active = false
    }
  }, [enabled, effectiveKey, clearAllTimers])

  // Persist updates back to IndexedDB 'workspaces' store (never runs when disabled)
  useEffect(() => {
    if (!enabled || !effectiveKey || !hydrated) return undefined

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      saveWorkspace(effectiveKey, {
        devices,
        eventLog,
        alerts,
        analyticsEvents: analyticsEvents.slice(-1200),
        nodePositions,
        networkLayout,
      }).catch(() => {
        // Ignore storage errors if quota/privacy blocks IndexedDB
      })
    }, 180)

    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current)
        saveTimerRef.current = null
      }
    }
  }, [enabled, effectiveKey, hydrated, devices, eventLog, alerts, analyticsEvents, nodePositions, networkLayout])

  // Subtle live simulated activity tick while mounted (disabled for registered accounts)
  useEffect(() => {
    if (!enabled) return undefined
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return undefined

    const intervalId = window.setInterval(() => {
      if (document.hidden) return
      setDevices((prev) =>
        prev.map((device) => ({
          ...device,
          activity: pushActivityPoint(device.activity, getNextActivityValue(device)),
        })),
      )
    }, 1800)

    return () => window.clearInterval(intervalId)
  }, [enabled])

  const showAlert = useCallback((payload) => {
    if (notifTimerRef.current) window.clearTimeout(notifTimerRef.current)
    setNotification({
      id: makeEventId('notif'),
      sender: 'SENTINEL',
      time: 'now',
      tone: 'warning',
      ...payload,
    })
    notifTimerRef.current = window.setTimeout(() => {
      setNotification(null)
      notifTimerRef.current = null
    }, 5200)
  }, [])

  const dismissNotification = useCallback(() => {
    if (notifTimerRef.current) {
      window.clearTimeout(notifTimerRef.current)
      notifTimerRef.current = null
    }
    setNotification(null)
  }, [])

  const recordAnalytics = useCallback((kind, deviceId, label, meta = {}) => {
    setAnalyticsEvents((prev) =>
      [
        ...prev,
        {
          id: makeEventId('anl'),
          timestampMs: Date.now(),
          kind,
          deviceId,
          label,
          category: meta.category || (kind === 'suspicious' ? 'security' : 'lifecycle'),
          deviceName: meta.deviceName || null,
          deviceCode: meta.deviceCode || null,
          deviceType: meta.deviceType || null,
          zone: meta.zone || null,
          description: meta.description || label,
          risk: meta.risk || (kind === 'suspicious' ? 'Medium' : null),
          incidentStatus: meta.incidentStatus || null,
          isSample: false,
        },
      ].slice(-1200),
    )
  }, [])

  const pushSecurityAlert = useCallback(
    (device, title, description, recommendation, risk, details = {}) => {
      // Guard against accidental duplicate incidents from rapid double triggers or strict re-renders
      const guardKey = `${device.id}|${title}|${risk}`
      const now = Date.now()
      if (
        lastIncidentGuardRef.current.key === guardKey &&
        now - lastIncidentGuardRef.current.at < 400
      ) {
        return
      }
      lastIncidentGuardRef.current = { key: guardKey, at: now }

      setAlerts((prev) => {
        const incidentId = getNextIncidentCode(prev)
        const newAlert = normalizeIncident({
          id: makeEventId('alert'),
          incidentId,
          deviceId: device.id,
          deviceName: device.name,
          deviceCode: device.code,
          title,
          description,
          flaggedReason:
            details.flaggedReason ||
            'Observed simulated activity deviated significantly from the configured baseline.',
          expectedBehaviour:
            details.expectedBehaviour ||
            `One routine reading every ${device.reportingInterval || 30} seconds`,
          observedBehaviour:
            details.observedBehaviour || 'Abnormal burst detected in simulated telemetry',
          recommendation,
          timestampMs: now,
          risk,
          status: 'Open',
          isUnread: true,
          timeline: [
            {
              id: makeEventId('tl'),
              action: 'Incident detected (simulated)',
              detail: details.timelineDetail || description,
              timestampMs: now,
            },
          ],
        })
        return [newAlert, ...prev].slice(0, 40)
      })
    },
    [],
  )

  const appendTimelineEntry = useCallback((alertId, action, detail) => {
    if (!alertId) return
    const entry = {
      id: makeEventId('tl'),
      action,
      detail,
      timestampMs: Date.now(),
    }
    setAlerts((prev) =>
      prev.map((item) =>
        item.id === alertId
          ? { ...item, timeline: [...(item.timeline || []), entry] }
          : item,
      ),
    )
  }, [])

  const appendEvent = useCallback((deviceId, deviceName, title, detail, tone) => {
    const eventEntry = {
      id: makeEventId('evt'),
      time: 'just now',
      title,
      detail,
      tone,
    }

    setEventLog((prev) => [{ ...eventEntry, deviceId, deviceName }, ...prev].slice(0, 24))
    return eventEntry
  }, [])

  const updateDevice = useCallback((deviceId, updater) => {
    setDevices((prev) =>
      prev.map((device) => (device.id === deviceId ? updater(device) : device)),
    )
  }, [])

  const scheduleTransition = useCallback((deviceId, delayMs, onFinish) => {
    if (transitionTimersRef.current[deviceId]) {
      window.clearTimeout(transitionTimersRef.current[deviceId])
    }
    transitionTimersRef.current[deviceId] = window.setTimeout(() => {
      delete transitionTimersRef.current[deviceId]
      onFinish()
    }, delayMs)
  }, [])

  /* ------------------------------------------------------------------------ */
  /* Device Registration, Edit, & Removal (Milestone 10)                      */
  /* ------------------------------------------------------------------------ */

  const addDevice = useCallback(
    ({ name, code, deviceType, zone, reportingInterval, description }) => {
      const cleanName = name.trim()
      const cleanCode = code.trim().toUpperCase()
      const template = getDeviceTypeTemplate(deviceType)
      const intervalNum = Number(reportingInterval)

      const duplicate = devices.some(
        (d) => d.code.trim().toLowerCase() === cleanCode.toLowerCase(),
      )
      if (duplicate) {
        return { ok: false, error: `Device ID "${cleanCode}" is already registered.` }
      }

      const id = `dev-${Date.now()}-${Math.floor(Math.random() * 1000)}`
      const regEvent = appendEvent(
        id,
        cleanName,
        'Device registered',
        `${cleanCode} (${deviceType}) added in ${zone.trim()} — initialized Offline.`,
        'startup',
      )
      recordAnalytics('normal', id, 'Device registered', {
        category: 'registration',
        deviceName: cleanName,
        deviceCode: cleanCode,
        deviceType: template.value,
        zone: zone.trim(),
        description: `Registered ${cleanName} (${cleanCode}) as ${template.value} in ${zone.trim()}.`,
      })

      const newDevice = {
        id,
        code: cleanCode,
        name: cleanName,
        type: template.category,
        deviceType: template.value,
        artworkId: template.artworkId,
        zone: zone.trim(),
        reportingInterval: intervalNum,
        description:
          description.trim() ||
          `Simulated ${template.value.toLowerCase()} registered for monitoring in ${zone.trim()}.`,
        operationalStatus: 'offline',
        health: 'healthy',
        securityRisk: 'low',
        isolated: false,
        readings: template.offlineReadings.map((r) => ({ ...r })),
        normalReadings: template.normalReadings.map((r) => ({ ...r })),
        offlineReadings: template.offlineReadings.map((r) => ({ ...r })),
        abnormalReadings: template.abnormalReadings.map((r) => ({ ...r })),
        activity: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
        events: [regEvent],
      }

      setDevices((prev) => [...prev, newDevice])
      showAlert({
        title: 'Device registered',
        message: `${cleanName} (${cleanCode}) has been added to your simulated network.`,
        risk: 'Low',
        tone: 'success',
      })

      return { ok: true, device: newDevice }
    },
    [devices, appendEvent, recordAnalytics, showAlert],
  )

  const editDevice = useCallback(
    (deviceId, { name, zone, reportingInterval, description }) => {
      const target = devices.find((d) => d.id === deviceId)
      if (!target) return { ok: false, error: 'Device not found.' }

      const cleanName = name.trim()
      const cleanZone = zone.trim()
      const intervalNum = Number(reportingInterval)
      const editEvt = appendEvent(
        target.id,
        cleanName,
        'Device details updated',
        `Updated configuration for ${target.code} (interval: ${intervalNum}s).`,
        'startup',
      )

      updateDevice(deviceId, (d) => ({
        ...d,
        name: cleanName,
        zone: cleanZone,
        reportingInterval: intervalNum,
        description: description.trim() || d.description,
        events: [editEvt, ...d.events].slice(0, 6),
      }))

      showAlert({
        title: 'Device updated',
        message: `${cleanName} (${target.code}) configuration saved locally.`,
        risk: 'Low',
        tone: 'info',
      })

      return { ok: true }
    },
    [devices, appendEvent, updateDevice, showAlert],
  )

  const removeDevice = useCallback(
    (deviceId) => {
      const target = devices.find((d) => d.id === deviceId)
      if (!target) return

      if (transitionTimersRef.current[deviceId]) {
        window.clearTimeout(transitionTimersRef.current[deviceId])
        delete transitionTimersRef.current[deviceId]
      }

      // Remove device from live collection while PRESERVING historical alerts & eventLog
      setDevices((prev) => prev.filter((d) => d.id !== deviceId))
      setNodePositions((prev) => {
        if (!prev[deviceId]) return prev
        const next = { ...prev }
        delete next[deviceId]
        return next
      })
      appendEvent(
        target.id,
        target.name,
        'Device removed',
        `${target.name} (${target.code}) was removed from the simulated network. Historical alerts preserved.`,
        'offline',
      )
      recordAnalytics('normal', target.id, 'Device removed', {
        category: 'removal',
        deviceName: target.name,
        deviceCode: target.code,
        deviceType: target.deviceType || target.type,
        zone: target.zone,
        description: `${target.name} (${target.code}) removed from live network. Historical records preserved.`,
      })
      showAlert({
        title: 'Device removed',
        message: `${target.name} (${target.code}) removed. Historical security alerts were preserved.`,
        risk: 'Low',
        tone: 'info',
      })
    },
    [devices, appendEvent, recordAnalytics, showAlert],
  )

  /* ------------------------------------------------------------------------ */
  /* Simulated Lifecycle, Fault, Security & Isolation Controls                */
  /* ------------------------------------------------------------------------ */

  const startDevice = useCallback(
    (deviceId) => {
      const target = devices.find((d) => d.id === deviceId)
      if (
        !target ||
        target.isolated ||
        target.operationalStatus !== 'offline' ||
        isTransitionStatus(target.operationalStatus)
      ) {
        return
      }

      const startEvt = appendEvent(
        target.id,
        target.name,
        'Starting device',
        'Simulated power-on sequence initiated.',
        'startup',
      )

      updateDevice(deviceId, (d) => ({
        ...d,
        operationalStatus: 'starting',
        activity: pushActivityPoint(d.activity, 28),
        events: [startEvt, ...d.events].slice(0, 6),
      }))

      scheduleTransition(deviceId, 1200, () => {
        const onlineEvt = appendEvent(
          target.id,
          target.name,
          'Device online',
          'Simulated startup completed and telemetry link restored.',
          'normal',
        )
        recordAnalytics('normal', target.id, 'Device started', {
          category: 'lifecycle',
          deviceName: target.name,
          deviceCode: target.code,
          deviceType: target.deviceType || target.type,
          zone: target.zone,
          description: `${target.name} (${target.code}) started and resumed simulated telemetry.`,
        })
        updateDevice(deviceId, (d) => ({
          ...d,
          operationalStatus: 'online',
          readings:
            d.securityRisk !== 'low'
              ? d.abnormalReadings.map((r) => ({ ...r }))
              : d.normalReadings.map((r) => ({ ...r })),
          activity: pushActivityPoint(d.activity, 38),
          events: [onlineEvt, ...d.events].slice(0, 6),
        }))
      })
    },
    [devices, appendEvent, recordAnalytics, updateDevice, scheduleTransition],
  )

  const shutdownDevice = useCallback(
    (deviceId) => {
      const target = devices.find((d) => d.id === deviceId)
      if (
        !target ||
        target.isolated ||
        target.operationalStatus !== 'online' ||
        isTransitionStatus(target.operationalStatus)
      ) {
        return
      }

      const downEvt = appendEvent(
        target.id,
        target.name,
        'Shutting down',
        'Simulated graceful shutdown started.',
        'offline',
      )

      updateDevice(deviceId, (d) => ({
        ...d,
        operationalStatus: 'shutting_down',
        activity: pushActivityPoint(d.activity, 14),
        events: [downEvt, ...d.events].slice(0, 6),
      }))

      scheduleTransition(deviceId, 1100, () => {
        const offEvt = appendEvent(
          target.id,
          target.name,
          'Device offline',
          'Simulated shutdown complete — no active telemetry.',
          'offline',
        )
        recordAnalytics('normal', target.id, 'Device shutdown', {
          category: 'lifecycle',
          deviceName: target.name,
          deviceCode: target.code,
          deviceType: target.deviceType || target.type,
          zone: target.zone,
          description: `${target.name} (${target.code}) completed graceful simulated shutdown.`,
        })
        updateDevice(deviceId, (d) => ({
          ...d,
          operationalStatus: 'offline',
          readings: d.offlineReadings.map((r) => ({ ...r })),
          activity: pushActivityPoint(d.activity, 4),
          events: [offEvt, ...d.events].slice(0, 6),
        }))
        showAlert({
          title: 'Device disconnected',
          message: `${target.name} (${target.code}) is now offline (simulated).`,
          risk: 'Low',
          tone: 'info',
        })
      })
    },
    [devices, appendEvent, recordAnalytics, updateDevice, scheduleTransition, showAlert],
  )

  const restartDevice = useCallback(
    (deviceId) => {
      const target = devices.find((d) => d.id === deviceId)
      if (
        !target ||
        target.isolated ||
        target.operationalStatus !== 'online' ||
        isTransitionStatus(target.operationalStatus)
      ) {
        return
      }

      const restartEvt = appendEvent(
        target.id,
        target.name,
        'Restarting device',
        'Simulated firmware reboot in progress.',
        'startup',
      )

      updateDevice(deviceId, (d) => ({
        ...d,
        operationalStatus: 'restarting',
        activity: pushActivityPoint(d.activity, 16),
        events: [restartEvt, ...d.events].slice(0, 6),
      }))

      scheduleTransition(deviceId, 1500, () => {
        const backEvt = appendEvent(
          target.id,
          target.name,
          'Restart completed',
          'Simulated node returned online cleanly.',
          'normal',
        )
        recordAnalytics('normal', target.id, 'Device restarted', {
          category: 'lifecycle',
          deviceName: target.name,
          deviceCode: target.code,
          deviceType: target.deviceType || target.type,
          zone: target.zone,
          description: `${target.name} (${target.code}) completed simulated restart cleanly.`,
        })
        updateDevice(deviceId, (d) => ({
          ...d,
          operationalStatus: 'online',
          activity: pushActivityPoint(d.activity, 36),
          events: [backEvt, ...d.events].slice(0, 6),
        }))
      })
    },
    [devices, appendEvent, recordAnalytics, updateDevice, scheduleTransition],
  )

  const isolateDevice = useCallback(
    (deviceId, sourceAlertId = null) => {
      const target = devices.find((d) => d.id === deviceId)
      if (!target || target.isolated || isTransitionStatus(target.operationalStatus)) {
        return
      }

      const evt = appendEvent(
        target.id,
        target.name,
        'Device isolated',
        `Simulated network communication halted for ${target.name} (${target.code}).`,
        'warning',
      )
      recordAnalytics('suspicious', target.id, 'Device isolated', {
        category: 'isolation',
        deviceName: target.name,
        deviceCode: target.code,
        deviceType: target.deviceType || target.type,
        zone: target.zone,
        risk: target.securityRisk === 'high' ? 'High' : 'Medium',
        description: `Network isolation enabled for ${target.name} (${target.code}) — simulated traffic paused.`,
      })

      if (sourceAlertId) {
        appendTimelineEntry(
          sourceAlertId,
          'Device isolated',
          `Simulated containment enabled on ${target.name} (${target.code}).`,
        )
      } else {
        pushSecurityAlert(
          target,
          'Device isolated from network',
          `Simulated containment enabled on ${target.name}. Network communication paused until restored.`,
          'Review device diagnostics before clicking Restore Device.',
          target.securityRisk === 'high' ? 'High' : 'Medium',
          {
            flaggedReason: 'Manual containment triggered by operator in simulation mode.',
            expectedBehaviour: 'Device connected to simulated SENTINEL network',
            observedBehaviour: 'Network isolation active — traffic paused',
            timelineDetail: `Operator isolated ${target.name} (${target.code}).`,
          },
        )
      }

      updateDevice(deviceId, (d) => ({
        ...d,
        isolated: true,
        readings: d.offlineReadings.map((r) => ({ ...r, value: 'Isolated' })),
        activity: pushActivityPoint(d.activity, 2),
        events: [evt, ...d.events].slice(0, 6),
      }))

      showAlert({
        title: 'Device isolated',
        message: `${target.name} (${target.code}) network traffic paused (simulated).`,
        risk: target.securityRisk === 'high' ? 'High' : 'Medium',
        tone: 'security',
      })
    },
    [
      devices,
      appendEvent,
      recordAnalytics,
      appendTimelineEntry,
      pushSecurityAlert,
      updateDevice,
      showAlert,
    ],
  )

  const simulateFault = useCallback(
    (deviceId) => {
      const target = devices.find((d) => d.id === deviceId)
      if (
        !target ||
        target.isolated ||
        target.operationalStatus !== 'online' ||
        isTransitionStatus(target.operationalStatus)
      ) {
        return
      }

      const evt = appendEvent(
        target.id,
        target.name,
        'Hardware warning simulated',
        'Simulated device health degraded to Warning state.',
        'warning',
      )
      recordAnalytics('suspicious', target.id, 'Hardware warning', {
        category: 'security',
        deviceName: target.name,
        deviceCode: target.code,
        deviceType: target.deviceType || target.type,
        zone: target.zone,
        risk: 'Low',
        incidentStatus: 'Open',
        description: `Simulated hardware warning degraded health on ${target.name} (${target.code}).`,
      })
      pushSecurityAlert(
        target,
        'Hardware warning detected',
        `Simulated health degradation recorded on ${target.name} (${target.zone}).`,
        'Inspect diagnostics and restore the device once reviewed.',
        'Low',
      )

      updateDevice(deviceId, (d) => ({
        ...d,
        health: 'warning',
        activity: pushActivityPoint(d.activity, 64),
        events: [evt, ...d.events].slice(0, 6),
      }))

      showAlert({
        title: 'Device warning',
        message: `Simulated hardware warning triggered on ${target.name}.`,
        risk: 'Low',
        tone: 'warning',
      })
    },
    [devices, appendEvent, recordAnalytics, pushSecurityAlert, updateDevice, showAlert],
  )

  const simulateAbnormalActivity = useCallback(
    (deviceId) => {
      const target = devices.find((d) => d.id === deviceId)
      if (
        !target ||
        target.isolated ||
        target.operationalStatus !== 'online' ||
        isTransitionStatus(target.operationalStatus)
      ) {
        return
      }

      const risk = target.securityRisk === 'high' ? 'High' : 'Medium'
      const evt = appendEvent(
        target.id,
        target.name,
        'Abnormal activity detected',
        `Unusual reporting frequency detected from ${target.name}.`,
        'warning',
      )
      recordAnalytics('suspicious', target.id, 'Abnormal activity spike', {
        category: 'security',
        deviceName: target.name,
        deviceCode: target.code,
        deviceType: target.deviceType || target.type,
        zone: target.zone,
        risk,
        incidentStatus: 'Open',
        description: `Unusual reporting frequency spike flagged on ${target.name} (${target.code}).`,
      })
      const interval = target.reportingInterval || 10
      pushSecurityAlert(
        target,
        'Abnormal reporting frequency',
        `Unusual reporting frequency detected from ${target.name} in ${target.zone}.`,
        'Consider isolating or restarting the simulated device after review.',
        risk,
        {
          flaggedReason:
            'The device is sending readings significantly more frequently than its configured interval.',
          expectedBehaviour: `One reading every ${interval} seconds`,
          observedBehaviour: `30 readings within ${interval} seconds (simulated)`,
          timelineDetail: `Reporting rate jumped far above configured ${interval}s interval.`,
        },
      )

      updateDevice(deviceId, (d) => ({
        ...d,
        health: 'warning',
        securityRisk: d.securityRisk === 'high' ? 'high' : 'medium',
        readings: d.abnormalReadings.map((r) => ({ ...r })),
        activity: pushActivityPoint(pushActivityPoint(d.activity, 86), 92),
        events: [evt, ...d.events].slice(0, 6),
      }))

      showAlert({
        title: 'Suspicious behaviour detected',
        message: `Unusual reporting frequency detected from ${target.name}.`,
        risk,
        tone: 'warning',
      })
    },
    [devices, appendEvent, recordAnalytics, pushSecurityAlert, updateDevice, showAlert],
  )

  const simulateUnauthorizedAccess = useCallback(
    (deviceId) => {
      const target = devices.find((d) => d.id === deviceId)
      if (
        !target ||
        target.isolated ||
        target.operationalStatus !== 'online' ||
        isTransitionStatus(target.operationalStatus)
      ) {
        return
      }

      const evt = appendEvent(
        target.id,
        target.name,
        'Unauthorized access attempt',
        `Simulated authentication failure logged on ${target.name}.`,
        'alert',
      )
      recordAnalytics('suspicious', target.id, 'Unauthorized access', {
        category: 'security',
        deviceName: target.name,
        deviceCode: target.code,
        deviceType: target.deviceType || target.type,
        zone: target.zone,
        risk: 'Critical',
        incidentStatus: 'Open',
        description: `Simulated unauthorized access attempt logged on ${target.name} (${target.code}).`,
      })
      pushSecurityAlert(
        target,
        'Unauthorized access attempt',
        `Simulated authentication failure recorded on ${target.name} (${target.zone}).`,
        'Isolate the node or investigate simulated access logs immediately.',
        'Critical',
        {
          flaggedReason:
            'Multiple unverified credentials attempted to access a protected simulated endpoint.',
          expectedBehaviour: 'Authenticated commands from trusted operator sessions',
          observedBehaviour: 'Repeated failed authentication requests (simulated)',
          timelineDetail: `Unauthorized access attempt flagged on ${target.name} (${target.code}).`,
        },
      )

      updateDevice(deviceId, (d) => ({
        ...d,
        health: 'warning',
        securityRisk: 'high',
        readings: d.abnormalReadings.map((r) => ({ ...r })),
        activity: pushActivityPoint(pushActivityPoint(d.activity, 94), 88),
        events: [evt, ...d.events].slice(0, 6),
      }))

      showAlert({
        title: 'Security alert',
        message: `Simulated authentication failure recorded on ${target.name}.`,
        risk: 'High',
        tone: 'security',
      })
    },
    [devices, appendEvent, recordAnalytics, pushSecurityAlert, updateDevice, showAlert],
  )

  const restoreDevice = useCallback(
    (deviceId, sourceAlertId = null) => {
      const target = devices.find((d) => d.id === deviceId)
      if (!target || isTransitionStatus(target.operationalStatus)) {
        return
      }

      const evt = appendEvent(
        target.id,
        target.name,
        'Device restored',
        'Simulated health, risk, network isolation, and telemetry restored to normal.',
        'normal',
      )
      recordAnalytics('normal', target.id, 'Device restored', {
        category: 'lifecycle',
        deviceName: target.name,
        deviceCode: target.code,
        deviceType: target.deviceType || target.type,
        zone: target.zone,
        description: `${target.name} (${target.code}) restored to normal simulated operation.`,
      })
      if (sourceAlertId) {
        appendTimelineEntry(
          sourceAlertId,
          'Device restored',
          `${target.name} (${target.code}) restored to normal simulated operation. Incident status remains independent.`,
        )
      }

      updateDevice(deviceId, (d) => ({
        ...d,
        operationalStatus: 'online',
        health: 'healthy',
        securityRisk: 'low',
        isolated: false,
        readings: d.normalReadings.map((r) => ({ ...r })),
        activity: pushActivityPoint(d.activity, 34),
        events: [evt, ...d.events].slice(0, 6),
      }))

      showAlert({
        title: 'Device restored',
        message: `${target.name} (${target.code}) returned to normal simulated operation.`,
        risk: 'Low',
        tone: 'success',
      })
    },
    [devices, appendEvent, recordAnalytics, appendTimelineEntry, updateDevice, showAlert],
  )

  const markAlertRead = useCallback((alertId) => {
    setAlerts((prev) =>
      prev.map((item) =>
        item.id === alertId ? { ...item, isUnread: false } : item,
      ),
    )
  }, [])

  const acknowledgeAlert = useCallback(
    (alertId) => {
      const target = alerts.find((item) => item.id === alertId)
      const now = Date.now()
      setAlerts((prev) =>
        prev.map((item) => {
          if (item.id !== alertId) return item
          if (item.status !== 'Open') return { ...item, isUnread: false }
          return {
            ...item,
            status: 'Acknowledged',
            isUnread: false,
            timeline: [
              ...(item.timeline || []),
              {
                id: makeEventId('tl'),
                action: 'Alert acknowledged',
                detail: 'Incident acknowledged for investigation.',
                timestampMs: now,
              },
            ],
          }
        }),
      )
      if (target && target.status === 'Open') {
        recordAnalytics('normal', target.deviceId, 'Alert acknowledged', {
          category: 'incident',
          deviceName: target.deviceName,
          deviceCode: target.deviceCode,
          risk: target.risk,
          incidentStatus: 'Acknowledged',
          description: `Acknowledged ${target.incidentId}: ${target.title}`,
        })
      }
    },
    [alerts, recordAnalytics],
  )

  const resolveAlert = useCallback(
    (alertId) => {
      const target = alerts.find((item) => item.id === alertId)
      const now = Date.now()
      setAlerts((prev) =>
        prev.map((item) => {
          if (item.id !== alertId || item.status === 'Resolved') return item
          return {
            ...item,
            status: 'Resolved',
            isUnread: false,
            timeline: [
              ...(item.timeline || []),
              {
                id: makeEventId('tl'),
                action: 'Marked as resolved',
                detail: 'Incident marked resolved (device health & isolation remain independent).',
                timestampMs: now,
              },
            ],
          }
        }),
      )
      if (target && target.status !== 'Resolved') {
        recordAnalytics('normal', target.deviceId, 'Incident resolved', {
          category: 'incident',
          deviceName: target.deviceName,
          deviceCode: target.deviceCode,
          risk: target.risk,
          incidentStatus: 'Resolved',
          description: `Resolved ${target.incidentId}: ${target.title}`,
        })
      }
    },
    [alerts, recordAnalytics],
  )

  const markAllAlertsRead = useCallback(() => {
    setAlerts((prev) => prev.map((item) => ({ ...item, isUnread: false })))
  }, [])

  const updateNodePosition = useCallback((nodeId, position) => {
    setNodePositions((prev) => ({
      ...prev,
      [nodeId]: { x: Math.round(position.x), y: Math.round(position.y) },
    }))
  }, [])

  const applyNetworkLayout = useCallback((layoutMode) => {
    setNetworkLayout(layoutMode)
    setNodePositions({})
  }, [])

  // Explicit 30-day sample history loader with duplicate-ID protection
  const loadSampleHistory = useCallback(() => {
    const { sampleEvents, sampleIncidents } = createSampleHistoryRecords(devices)

    let addedEvents = 0
    setAnalyticsEvents((prev) => {
      const existingIds = new Set(prev.map((e) => e.id))
      const fresh = sampleEvents.filter((e) => !existingIds.has(e.id))
      addedEvents = fresh.length
      if (fresh.length === 0) return prev
      return [...prev, ...fresh].slice(-1200)
    })

    setAlerts((prev) => {
      const existingIds = new Set(prev.map((a) => a.id))
      const fresh = sampleIncidents.filter((a) => !existingIds.has(a.id))
      if (fresh.length === 0) return prev
      return [...prev, ...fresh].sort((a, b) => b.timestampMs - a.timestampMs)
    })

    showAlert({
      title: addedEvents > 0 ? 'Sample history loaded' : 'Sample history already loaded',
      message:
        addedEvents > 0
          ? `Added clearly labelled 30-day demonstration records (separate from live simulation events).`
          : 'No duplicate records were created — sample history is already active.',
      risk: 'Low',
      tone: 'info',
    })
  }, [devices, showAlert])

  const clearSampleHistory = useCallback(() => {
    setAnalyticsEvents((prev) => prev.filter((e) => !e.isSample))
    setAlerts((prev) => prev.filter((a) => !a.isSample))
    showAlert({
      title: 'Sample history removed',
      message: 'All user-generated simulation events and incidents were preserved.',
      risk: 'Low',
      tone: 'info',
    })
  }, [showAlert])

  const resetSimulation = useCallback(() => {
    if (!enabled) return
    clearAllTimers()
    lastIncidentGuardRef.current = { key: '', at: 0 }
    setDevices(cloneInitialDevices())
    setEventLog(INITIAL_EVENT_LOG.map((item) => ({ ...item })))
    setAlerts(createInitialAlerts())
    setAnalyticsEvents(createInitialAnalyticsEvents())
    setNodePositions({})
    setNetworkLayout('radial')
    setNotification(null)
    if (effectiveKey) {
      clearWorkspace(effectiveKey).catch(() => {})
    }
  }, [enabled, clearAllTimers, effectiveKey])

  const summary = useMemo(() => {
    const total = devices.length
    const online = devices.filter(
      (d) => !d.isolated && d.operationalStatus === 'online',
    ).length
    const offline = devices.filter(
      (d) => !d.isolated && d.operationalStatus === 'offline',
    ).length
    const warnings = devices.filter(
      (d) => d.health !== 'healthy' || d.securityRisk !== 'low',
    ).length
    const isolated = devices.filter((d) => d.isolated).length
    const totalIncidents = alerts.length
    const openAlerts = alerts.filter((a) => a.status === 'Open').length
    const highCriticalAlerts = alerts.filter(
      (a) => a.status !== 'Resolved' && (a.risk === 'High' || a.risk === 'Critical'),
    ).length
    const resolvedIncidents = alerts.filter((a) => a.status === 'Resolved').length
    const activeAlerts = alerts.filter((a) => a.status !== 'Resolved').length
    const unreadAlerts = alerts.filter((a) => a.isUnread).length

    const hasSampleHistory =
      analyticsEvents.some((e) => e.isSample) || alerts.some((a) => a.isSample)

    return {
      total,
      online,
      offline,
      warnings,
      isolated,
      totalIncidents,
      openAlerts,
      highCriticalAlerts,
      resolvedIncidents,
      activeAlerts,
      unreadAlerts,
      hasSampleHistory,
    }
  }, [devices, alerts, analyticsEvents])

  return {
    hydrated,
    devices,
    summary,
    eventLog,
    alerts,
    analyticsEvents,
    nodePositions,
    networkLayout,
    notification,
    dismissNotification,
    addDevice,
    editDevice,
    removeDevice,
    startDevice,
    shutdownDevice,
    restartDevice,
    isolateDevice,
    simulateFault,
    simulateAbnormalActivity,
    simulateUnauthorizedAccess,
    restoreDevice,
    markAlertRead,
    acknowledgeAlert,
    resolveAlert,
    markAllAlertsRead,
    updateNodePosition,
    applyNetworkLayout,
    loadSampleHistory,
    clearSampleHistory,
    resetSimulation,
  }
}
