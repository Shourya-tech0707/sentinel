import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  createBackendDevice,
  deleteBackendDevice,
  getBackendDeviceSummary,
  listBackendDevices,
  mapBackendDeviceToUi,
  updateBackendDevice,
} from '../services/deviceService.js'

const EMPTY_SUMMARY = {
  total: 0,
  online: 0,
  offline: 0,
  warnings: 0,
  isolated: 0,
  totalIncidents: 0,
  openAlerts: 0,
  highCriticalAlerts: 0,
  resolvedIncidents: 0,
  activeAlerts: 0,
  unreadAlerts: 0,
  hasSampleHistory: false,
}

/*
  Authoritative backend device state hook for REGISTERED ACCOUNTS.
  - Fetches real devices & summary directly from FastAPI (/api/devices*).
  - Never inserts sample devices, fake readings, or fake alerts.
  - Calls onUnauthorized() cleanly if the backend returns HTTP 401.
*/
export function useBackendDevices({ enabled, accountKey, onUnauthorized }) {
  const [state, setState] = useState({
    accountKey: null,
    devices: [],
    apiSummary: null,
    loading: enabled,
    error: '',
  })
  const [notification, setNotification] = useState(null)
  const notifTimerRef = useRef(null)
  const deletingIdsRef = useRef(new Set())
  const generationRef = useRef(0)

  const clearNotifTimer = useCallback(() => {
    if (notifTimerRef.current) {
      window.clearTimeout(notifTimerRef.current)
      notifTimerRef.current = null
    }
  }, [])

  useEffect(() => clearNotifTimer, [clearNotifTimer])

  const showToast = useCallback(
    (payload) => {
      clearNotifTimer()
      setNotification({
        id: `api-notif-${Date.now()}`,
        sender: 'SENTINEL',
        time: 'now',
        tone: 'info',
        risk: 'Low',
        ...payload,
      })
      notifTimerRef.current = window.setTimeout(() => {
        setNotification(null)
        notifTimerRef.current = null
      }, 4500)
    },
    [clearNotifTimer],
  )

  const dismissNotification = useCallback(() => {
    clearNotifTimer()
    setNotification(null)
  }, [clearNotifTimer])

  const refresh = useCallback(async ({ silent = false } = {}) => {
    if (!enabled) return
    const gen = generationRef.current
    if (!silent) {
      setState((prev) => ({
        ...prev,
        loading: true,
        error: '',
      }))
    }
    try {
      const [rawList, rawSummary] = await Promise.all([
        listBackendDevices(),
        getBackendDeviceSummary(),
      ])
      if (gen !== generationRef.current) return
      setState({
        accountKey,
        devices: Array.isArray(rawList) ? rawList.map(mapBackendDeviceToUi) : [],
        apiSummary: rawSummary,
        loading: false,
        error: '',
      })
    } catch (err) {
      if (gen !== generationRef.current) return
      if (err?.status === 401) {
        setState({ accountKey, devices: [], apiSummary: null, loading: false, error: '' })
        onUnauthorized?.()
        return
      }
      if (!silent) {
        setState((prev) => ({
          ...prev,
          accountKey,
          loading: false,
          error: err?.message || 'Unable to connect to SENTINEL services. Please try again.',
        }))
      }
    }
  }, [enabled, accountKey, onUnauthorized])

  // Clear stale responses safely via generation guard and fetch fresh account data
  useEffect(() => {
    generationRef.current += 1
    if (!enabled) return undefined
    const gen = generationRef.current
    Promise.all([listBackendDevices(), getBackendDeviceSummary()])
      .then(([rawList, rawSummary]) => {
        if (gen !== generationRef.current) return
        setState({
          accountKey,
          devices: Array.isArray(rawList) ? rawList.map(mapBackendDeviceToUi) : [],
          apiSummary: rawSummary,
          loading: false,
          error: '',
        })
      })
      .catch((err) => {
        if (gen !== generationRef.current) return
        if (err?.status === 401) {
          setState({ accountKey, devices: [], apiSummary: null, loading: false, error: '' })
          onUnauthorized?.()
          return
        }
        setState({
          accountKey,
          devices: [],
          apiSummary: null,
          loading: false,
          error: err?.message || 'Unable to connect to SENTINEL services. Please try again.',
        })
      })
    return () => {
      generationRef.current += 1
    }
  }, [enabled, accountKey, onUnauthorized])

  const isForAccount = enabled && state.accountKey === accountKey
  const devices = isForAccount ? state.devices : []
  const apiSummary = isForAccount ? state.apiSummary : null
  const loading = enabled && (!isForAccount || state.loading)
  const error = isForAccount ? state.error : ''

  const addDevice = useCallback(
    async ({ name, deviceType, zone, reportingInterval }) => {
      try {
        const created = await createBackendDevice({
          name,
          deviceType,
          zone,
          reportingInterval,
        })
        await refresh()
        showToast({
          title: 'Device registered',
          message: `${created.name} (${created.device_id}) saved to your account.`,
          tone: 'success',
        })
        return { ok: true, device: mapBackendDeviceToUi(created) }
      } catch (err) {
        if (err?.status === 401) {
          onUnauthorized?.()
        }
        return { ok: false, error: err?.message || 'Could not register device.' }
      }
    },
    [refresh, showToast, onUnauthorized],
  )

  const editDevice = useCallback(
    async (deviceId, { name, deviceType, zone, reportingInterval }) => {
      try {
        const updated = await updateBackendDevice(deviceId, {
          name,
          deviceType,
          zone,
          reportingInterval,
        })
        await refresh()
        showToast({
          title: 'Device updated',
          message: `${updated.name} (${updated.device_id}) changes saved.`,
          tone: 'info',
        })
        return { ok: true, device: mapBackendDeviceToUi(updated) }
      } catch (err) {
        if (err?.status === 401) {
          onUnauthorized?.()
        }
        return { ok: false, error: err?.message || 'Could not update device.' }
      }
    },
    [refresh, showToast, onUnauthorized],
  )

  const removeDevice = useCallback(
    async (deviceId) => {
      if (deletingIdsRef.current.has(deviceId)) {
        return { ok: false, skipped: true, error: 'Deletion already in progress.' }
      }
      deletingIdsRef.current.add(deviceId)
      try {
        await deleteBackendDevice(deviceId)
        await refresh()
        showToast({
          title: 'Device removed',
          message: `${deviceId} has been removed from your account.`,
          tone: 'info',
        })
        return { ok: true }
      } catch (err) {
        if (err?.status === 401) {
          onUnauthorized?.()
        }
        const message = err?.message || 'Could not remove device.'
        showToast({
          title: 'Removal failed',
          message,
          tone: 'warning',
        })
        return { ok: false, error: message }
      } finally {
        deletingIdsRef.current.delete(deviceId)
      }
    },
    [refresh, showToast, onUnauthorized],
  )

  const summary = useMemo(() => {
    if (!apiSummary) return EMPTY_SUMMARY
    return {
      ...EMPTY_SUMMARY,
      total: apiSummary.total_devices ?? devices.length,
      online: apiSummary.online_devices ?? 0,
      offline: apiSummary.offline_devices ?? 0,
      warnings: apiSummary.high_risk_devices ?? 0,
    }
  }, [apiSummary, devices.length])

  return {
    devices,
    summary,
    loading,
    error,
    notification,
    dismissNotification,
    refresh,
    addDevice,
    editDevice,
    removeDevice,
  }
}
