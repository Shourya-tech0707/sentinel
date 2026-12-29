/*
  Authoritative backend monitoring, alerts, health, and analytics hook (B11.1).
  - Polls summary/unresolved alerts/health every 5s (non-overlapping, cancellable).
  - Polls aggregated analytics every 20s using the LATEST filter spec ref (no stale closure).
  - Recomputes rolling time windows dynamically while keeping fixed custom date ranges stable.
  - Supports server-side alert filtering and Load More pagination so older incidents stay accessible.
  - Tracks per-alert { statusKey, riskLevel } so escalated alerts trigger a new notification
    without repeating notifications during ordinary polling or initial page load.
*/

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { resolveTimeWindow } from '../data/analyticsHelpers.js'
import {
  acknowledgeBackendAlert,
  getBackendAlertSummary,
  listBackendAlerts,
  mapBackendAlertToUi,
  resolveBackendAlert,
} from '../services/alertService.js'
import {
  deriveMonitoringState,
  getAccountAnalytics,
  getAccountTelemetrySummary,
  getHealthStatus,
} from '../services/telemetryService.js'

const MONITOR_POLL_MS = 5000
const ANALYTICS_POLL_MS = 20000
export const ALERTS_PAGE_SIZE = 25

const RISK_RANK = {
  unknown: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
}

export const DEFAULT_ANALYTICS_PARAMS = {
  range: '24h',
  customStart: '',
  customEnd: '',
  deviceId: 'all',
  deviceType: 'all',
  location: 'all',
  riskLevel: 'all',
  buckets: 12,
}

export const DEFAULT_ALERT_FILTERS = {
  status: 'unresolved', // 'unresolved' | 'active' | 'acknowledged' | 'resolved' | 'all'
  riskLevel: 'all',
  deviceId: 'all',
}

/*
  Resolves a filter specification into exact API query params at fetch time.
  - Rolling presets (1h/24h/7d/30d) advance continuously with `nowMs`.
  - Custom ranges preserve the exact user-selected fixed start/end dates.
*/
export function buildAnalyticsRequestParams(spec = DEFAULT_ANALYTICS_PARAMS, nowMs = Date.now()) {
  const merged = { ...DEFAULT_ANALYTICS_PARAMS, ...spec }
  const bounds = resolveTimeWindow(merged.range, merged.customStart, merged.customEnd, nowMs)
  const buckets = merged.buckets || (merged.range === '1h' || merged.range === '24h' ? 12 : 14)

  return {
    startTime: new Date(bounds.startMs).toISOString(),
    endTime: new Date(bounds.endMs).toISOString(),
    deviceId: merged.deviceId || 'all',
    deviceType: merged.deviceType || 'all',
    location: merged.location || 'all',
    riskLevel: merged.riskLevel ? merged.riskLevel.toLowerCase() : 'all',
    buckets,
    tzOffsetMinutes: new Date(nowMs).getTimezoneOffset(),
  }
}

/*
  Merges paginated alert pages by alert ID while preserving server chronological order.
*/
export function mergeAlertPages(existingItems, incomingItems) {
  const seen = new Set()
  const merged = []
  for (let i = 0; i < existingItems.length; i += 1) {
    const item = existingItems[i]
    if (!seen.has(item.id)) {
      seen.add(item.id)
      merged.push(item)
    }
  }
  for (let i = 0; i < incomingItems.length; i += 1) {
    const item = incomingItems[i]
    if (!seen.has(item.id)) {
      seen.add(item.id)
      merged.push(item)
    }
  }
  return merged
}

/*
  Refreshes paginated alert history across multiple backend pages without truncating
  past the 200-row API page limit. Stops cleanly once `targetCount`, server `total`,
  or an empty/short page is reached.
*/
export async function fetchPaginatedAlertSnapshot({
  targetCount,
  pageSize = 200,
  fetchPage,
}) {
  const safeTarget = Math.max(ALERTS_PAGE_SIZE, Number(targetCount) || ALERTS_PAGE_SIZE)
  const safePageSize = Math.max(1, Math.min(200, Number(pageSize) || 200))
  let accumulated = []
  let total = 0
  let offset = 0

  while (accumulated.length < safeTarget) {
    const limit = Math.min(safePageSize, safeTarget - accumulated.length)
    const res = await fetchPage({ limit, offset })
    const rawItems = Array.isArray(res?.items) ? res.items : []
    total = Number(res?.total ?? accumulated.length + rawItems.length)
    accumulated = mergeAlertPages(accumulated, rawItems)
    offset += rawItems.length

    if (rawItems.length === 0 || rawItems.length < limit || offset >= total) {
      break
    }
  }

  return { items: accumulated, total }
}

/*
  Pure helper exported for automated regression testing of alert escalation notifications.
  Tracks `{ statusKey, riskLevel }` per alert ID inside `seenStatesMap` (Map):
    - Initial load: records baseline states silently (returns null).
    - New active medium/high/critical alert: notifies once.
    - Existing alert escalating to active at a higher risk level (e.g. acknowledged medium -> active high): notifies once.
    - Resolved alert reopening as active medium/high/critical: notifies once.
    - Ordinary polling with unchanged state, acknowledgement, resolution, or de-escalation: silent.
*/
export function pickNewAlertNotification(alerts, seenStatesMap, isInitialLoad) {
  if (!Array.isArray(alerts) || alerts.length === 0) return null
  if (isInitialLoad) {
    alerts.forEach((a) => {
      seenStatesMap.set(a.id, { statusKey: a.statusKey, riskLevel: a.riskLevel })
    })
    return null
  }

  let chosen = null
  for (let i = 0; i < alerts.length; i += 1) {
    const a = alerts[i]
    const prev = seenStatesMap.get(a.id)
    seenStatesMap.set(a.id, { statusKey: a.statusKey, riskLevel: a.riskLevel })

    const isActionableRisk =
      a.riskLevel === 'high' || a.riskLevel === 'medium' || a.riskLevel === 'critical'
    if (a.statusKey !== 'active' || !isActionableRisk) continue

    const isBrandNew = !prev
    const isEscalated =
      Boolean(prev) && (RISK_RANK[a.riskLevel] || 0) > (RISK_RANK[prev.riskLevel] || 0)
    const isReopened = Boolean(prev) && prev.statusKey === 'resolved'

    if (isBrandNew || isEscalated || isReopened) {
      if (
        !chosen ||
        (RISK_RANK[a.riskLevel] || 0) > (RISK_RANK[chosen.riskLevel] || 0)
      ) {
        chosen = { ...a, _isEscalation: isEscalated }
      }
    }
  }

  return chosen
}

function mapAlertFilterStatusToApi(status) {
  if (!status || status === 'all') return undefined
  if (status === 'open') return 'active'
  return status
}

export function useBackendMonitoring({
  enabled,
  accountKey,
  onUnauthorized,
  onRefreshDevices,
}) {
  const [health, setHealth] = useState(null)
  const [telemetrySummary, setTelemetrySummary] = useState(null)
  const [unresolvedAlerts, setUnresolvedAlerts] = useState([])
  const [pagedAlerts, setPagedAlerts] = useState([])
  const [alertTotal, setAlertTotal] = useState(0)
  const [alertFilters, setAlertFilters] = useState(DEFAULT_ALERT_FILTERS)
  const [loadingAlertsPage, setLoadingAlertsPage] = useState(false)
  const [loadingMoreAlerts, setLoadingMoreAlerts] = useState(false)
  const [alertSummary, setAlertSummary] = useState(null)
  const [analytics, setAnalytics] = useState(null)
  const [analyticsParams, setAnalyticsParams] = useState(DEFAULT_ANALYTICS_PARAMS)

  const [lastUpdatedAt, setLastUpdatedAt] = useState(null)
  const [monitoringLoading, setMonitoringLoading] = useState(enabled)
  const [analyticsLoading, setAnalyticsLoading] = useState(enabled)
  const [monitoringError, setMonitoringError] = useState('')
  const [analyticsError, setAnalyticsError] = useState('')
  const [alertBusyId, setAlertBusyId] = useState(null)
  const [alertActionError, setAlertActionError] = useState('')
  const [alertNotification, setAlertNotification] = useState(null)

  const generationRef = useRef(0)
  const monitorInFlightRef = useRef(false)
  const analyticsInFlightRef = useRef(false)
  const alertPageInFlightRef = useRef(false)
  const monitorAbortRef = useRef(null)
  const analyticsAbortRef = useRef(null)
  const alertPageAbortRef = useRef(null)

  const analyticsParamsRef = useRef(DEFAULT_ANALYTICS_PARAMS)
  const alertFiltersRef = useRef(DEFAULT_ALERT_FILTERS)
  const pagedCountRef = useRef(0)

  const seenAlertStatesRef = useRef(new Map())
  const alertsInitializedRef = useRef(false)
  const notifTimerRef = useRef(null)

  useEffect(() => {
    analyticsParamsRef.current = analyticsParams
  }, [analyticsParams])

  useEffect(() => {
    alertFiltersRef.current = alertFilters
  }, [alertFilters])

  const clearNotifTimer = useCallback(() => {
    if (notifTimerRef.current) {
      window.clearTimeout(notifTimerRef.current)
      notifTimerRef.current = null
    }
  }, [])

  const dismissAlertNotification = useCallback(() => {
    clearNotifTimer()
    setAlertNotification(null)
  }, [clearNotifTimer])

  const emitNewAlertToast = useCallback(
    (alert) => {
      clearNotifTimer()
      setAlertNotification({
        id: `backend-alert-${alert.id}-${alert.statusKey}-${alert.riskLevel}-${alert.occurrenceCount}`,
        alertId: alert.id,
        sender: 'SENTINEL',
        time: 'now',
        title: alert._isEscalation
          ? `${alert.incidentId} Escalated · ${alert.deviceName}`
          : `${alert.incidentId} · ${alert.deviceName}`,
        message: alert.description,
        risk: alert.risk,
        tone: alert.riskLevel === 'high' || alert.riskLevel === 'critical' ? 'security' : 'warning',
      })
      notifTimerRef.current = window.setTimeout(() => {
        setAlertNotification(null)
        notifTimerRef.current = null
      }, 6500)
    },
    [clearNotifTimer],
  )

  const fetchAlertPage = useCallback(
    async ({ filtersOverride, offset = 0, append = false, isBackground = false } = {}) => {
      if (!enabled) return
      if (append && alertPageInFlightRef.current) return
      if (!append && !isBackground && alertPageAbortRef.current) {
        alertPageAbortRef.current.abort()
      }
      if (isBackground && alertPageInFlightRef.current) return

      const activeFilters = filtersOverride || alertFiltersRef.current
      const apiStatus = mapAlertFilterStatusToApi(activeFilters.status)

      alertPageInFlightRef.current = true
      const gen = generationRef.current
      const controller = new AbortController()
      alertPageAbortRef.current = controller

      if (append) setLoadingMoreAlerts(true)
      else if (!isBackground) setLoadingAlertsPage(true)

      try {
        let mapped = []
        let total = 0

        if (isBackground && !append && pagedCountRef.current > 200) {
          // Preserve full loaded history (>200 alerts) across background refreshes
          const snapshot = await fetchPaginatedAlertSnapshot({
            targetCount: pagedCountRef.current,
            pageSize: 200,
            fetchPage: async ({ limit, offset: pageOffset }) => {
              const pageRes = await listBackendAlerts(
                {
                  status: apiStatus,
                  riskLevel: activeFilters.riskLevel,
                  deviceId: activeFilters.deviceId,
                  limit,
                  offset: pageOffset,
                },
                { signal: controller.signal },
              )
              return {
                total: pageRes?.total,
                items: Array.isArray(pageRes?.items)
                  ? pageRes.items.map(mapBackendAlertToUi)
                  : [],
              }
            },
          })
          mapped = snapshot.items
          total = snapshot.total
        } else {
          const requestLimit = isBackground
            ? Math.min(200, Math.max(ALERTS_PAGE_SIZE, pagedCountRef.current))
            : ALERTS_PAGE_SIZE
          const res = await listBackendAlerts(
            {
              status: apiStatus,
              riskLevel: activeFilters.riskLevel,
              deviceId: activeFilters.deviceId,
              limit: requestLimit,
              offset: append ? offset : 0,
            },
            { signal: controller.signal },
          )
          mapped = Array.isArray(res?.items) ? res.items.map(mapBackendAlertToUi) : []
          total = Number(res?.total ?? mapped.length)
        }

        if (gen !== generationRef.current) return
        setAlertTotal(total)

        if (append) {
          setPagedAlerts((prev) => {
            const next = mergeAlertPages(prev, mapped)
            pagedCountRef.current = next.length
            return next
          })
        } else {
          pagedCountRef.current = mapped.length
          setPagedAlerts(mapped)
        }
        setAlertActionError('')
      } catch (err) {
        if (err?.code === 'ABORTED' || gen !== generationRef.current) return
        if (err?.status === 401) {
          onUnauthorized?.()
          return
        }
        if (!isBackground) {
          setAlertActionError(err?.message || 'Unable to load security alerts right now.')
        }
      } finally {
        if (gen === generationRef.current) {
          alertPageInFlightRef.current = false
          setLoadingAlertsPage(false)
          setLoadingMoreAlerts(false)
        }
      }
    },
    [enabled, onUnauthorized],
  )

  const fetchMonitoring = useCallback(
    async ({ isBackground = false } = {}) => {
      if (!enabled || monitorInFlightRef.current) return
      monitorInFlightRef.current = true
      const gen = generationRef.current
      const controller = new AbortController()
      monitorAbortRef.current = controller

      if (!isBackground) setMonitoringLoading(true)

      try {
        const [healthRes, telemRes, unresolvedRes, alertSumRes] = await Promise.all([
          getHealthStatus({ signal: controller.signal }).catch((err) => {
            if (err?.code === 'ABORTED') throw err
            return null
          }),
          getAccountTelemetrySummary({ signal: controller.signal }),
          // Fetch unresolved alerts independently so escalation notifications
          // catch even older acknowledged alerts that escalate to high risk.
          listBackendAlerts(
            { status: 'unresolved', limit: 200, offset: 0 },
            { signal: controller.signal },
          ),
          getBackendAlertSummary({ signal: controller.signal }),
        ])

        if (gen !== generationRef.current) return

        setHealth(healthRes)
        setTelemetrySummary(telemRes)
        setAlertSummary(alertSumRes)

        const mappedUnresolved = Array.isArray(unresolvedRes?.items)
          ? unresolvedRes.items.map(mapBackendAlertToUi)
          : []
        setUnresolvedAlerts(mappedUnresolved)

        const newAlert = pickNewAlertNotification(
          mappedUnresolved,
          seenAlertStatesRef.current,
          !alertsInitializedRef.current,
        )
        alertsInitializedRef.current = true
        if (newAlert) {
          emitNewAlertToast(newAlert)
        }

        setMonitoringError('')
        setLastUpdatedAt(new Date())

        // Refresh the currently viewed paginated alert list in-place (preserving loaded depth)
        fetchAlertPage({ isBackground: true })

        // Keep device online/offline/risk statuses in sync on background polls
        if (isBackground && onRefreshDevices) {
          onRefreshDevices({ silent: true })
        }
      } catch (err) {
        if (err?.code === 'ABORTED' || gen !== generationRef.current) return
        if (err?.status === 401) {
          setUnresolvedAlerts([])
          setPagedAlerts([])
          setAlertTotal(0)
          setAlertSummary(null)
          setTelemetrySummary(null)
          setHealth(null)
          onUnauthorized?.()
          return
        }
        setMonitoringError(
          err?.message || 'Unable to connect to SENTINEL monitoring services.',
        )
      } finally {
        if (gen === generationRef.current) {
          monitorInFlightRef.current = false
          setMonitoringLoading(false)
        }
      }
    },
    [enabled, emitNewAlertToast, fetchAlertPage, onUnauthorized, onRefreshDevices],
  )

  const fetchAnalytics = useCallback(
    async (specOverride, { isBackground = false } = {}) => {
      if (!enabled) return
      if (isBackground && analyticsInFlightRef.current) return
      if (!isBackground && analyticsAbortRef.current) {
        analyticsAbortRef.current.abort()
      }

      // Always read the LATEST filter spec ref when polling so intervals never go stale
      const activeSpec = specOverride || analyticsParamsRef.current
      const requestParams = buildAnalyticsRequestParams(activeSpec)

      analyticsInFlightRef.current = true
      const gen = generationRef.current
      const controller = new AbortController()
      analyticsAbortRef.current = controller

      if (!isBackground) setAnalyticsLoading(true)

      try {
        const res = await getAccountAnalytics(requestParams, {
          signal: controller.signal,
        })
        if (gen !== generationRef.current) return
        setAnalytics(res)
        setAnalyticsError('')
      } catch (err) {
        if (err?.code === 'ABORTED' || gen !== generationRef.current) return
        if (err?.status === 401) {
          setAnalytics(null)
          onUnauthorized?.()
          return
        }
        setAnalyticsError(
          err?.message || 'Unable to load analytics from the server right now.',
        )
      } finally {
        if (gen === generationRef.current) {
          analyticsInFlightRef.current = false
          setAnalyticsLoading(false)
        }
      }
    },
    [enabled, onUnauthorized],
  )

  // Keep latest callbacks accessible inside the long-lived polling effect without stale closures
  const fetchMonitoringRef = useRef(fetchMonitoring)
  const fetchAnalyticsRef = useRef(fetchAnalytics)
  const fetchAlertPageRef = useRef(fetchAlertPage)

  useEffect(() => {
    fetchMonitoringRef.current = fetchMonitoring
  }, [fetchMonitoring])

  useEffect(() => {
    fetchAnalyticsRef.current = fetchAnalytics
  }, [fetchAnalytics])

  useEffect(() => {
    fetchAlertPageRef.current = fetchAlertPage
  }, [fetchAlertPage])

  // Reset completely when disabled or account changes (prevents cross-account leaks)
  useEffect(() => {
    generationRef.current += 1
    if (monitorAbortRef.current) monitorAbortRef.current.abort()
    if (analyticsAbortRef.current) analyticsAbortRef.current.abort()
    if (alertPageAbortRef.current) alertPageAbortRef.current.abort()
    monitorInFlightRef.current = false
    analyticsInFlightRef.current = false
    alertPageInFlightRef.current = false
    seenAlertStatesRef.current = new Map()
    alertsInitializedRef.current = false
    pagedCountRef.current = 0
    analyticsParamsRef.current = DEFAULT_ANALYTICS_PARAMS
    alertFiltersRef.current = DEFAULT_ALERT_FILTERS
    clearNotifTimer()

    if (!enabled) {
      return undefined
    }

    fetchMonitoringRef.current({ isBackground: false })
    fetchAlertPageRef.current({ filtersOverride: DEFAULT_ALERT_FILTERS, offset: 0, append: false })
    fetchAnalyticsRef.current(DEFAULT_ANALYTICS_PARAMS, { isBackground: false })

    const monitorTimer = window.setInterval(() => {
      if (!document.hidden) {
        fetchMonitoringRef.current({ isBackground: true })
      }
    }, MONITOR_POLL_MS)

    const analyticsTimer = window.setInterval(() => {
      if (!document.hidden) {
        fetchAnalyticsRef.current(undefined, { isBackground: true })
      }
    }, ANALYTICS_POLL_MS)

    const handleVisibility = () => {
      if (!document.hidden) {
        fetchMonitoringRef.current({ isBackground: true })
        fetchAnalyticsRef.current(undefined, { isBackground: true })
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      generationRef.current += 1
      window.clearInterval(monitorTimer)
      window.clearInterval(analyticsTimer)
      document.removeEventListener('visibilitychange', handleVisibility)
      if (monitorAbortRef.current) monitorAbortRef.current.abort()
      if (analyticsAbortRef.current) analyticsAbortRef.current.abort()
      if (alertPageAbortRef.current) alertPageAbortRef.current.abort()
      clearNotifTimer()
    }
  }, [enabled, accountKey, clearNotifTimer])

  const updateAnalyticsParams = useCallback(
    (nextSpec) => {
      const merged = { ...DEFAULT_ANALYTICS_PARAMS, ...nextSpec }
      analyticsParamsRef.current = merged
      setAnalyticsParams(merged)
      if (enabled) {
        fetchAnalytics(merged, { isBackground: false })
      }
    },
    [enabled, fetchAnalytics],
  )

  const updateAlertFilters = useCallback(
    (nextFilters) => {
      const merged = { ...DEFAULT_ALERT_FILTERS, ...nextFilters }
      alertFiltersRef.current = merged
      setAlertFilters(merged)
      if (enabled) {
        pagedCountRef.current = 0
        fetchAlertPage({ filtersOverride: merged, offset: 0, append: false })
      }
    },
    [enabled, fetchAlertPage],
  )

  const loadMoreAlerts = useCallback(() => {
    if (!enabled || loadingMoreAlerts || alertPageInFlightRef.current) return
    fetchAlertPage({
      filtersOverride: alertFiltersRef.current,
      offset: pagedCountRef.current,
      append: true,
    })
  }, [enabled, loadingMoreAlerts, fetchAlertPage])

  const acknowledgeAlert = useCallback(
    async (alertId) => {
      if (!enabled || alertBusyId) return { ok: false }
      setAlertBusyId(alertId)
      setAlertActionError('')
      try {
        await acknowledgeBackendAlert(alertId)
        await Promise.all([
          fetchMonitoring({ isBackground: true }),
          fetchAnalytics(undefined, { isBackground: true }),
        ])
        return { ok: true }
      } catch (err) {
        if (err?.status === 401) {
          onUnauthorized?.()
        }
        const msg = err?.message || 'Could not acknowledge alert.'
        setAlertActionError(msg)
        return { ok: false, error: msg }
      } finally {
        setAlertBusyId(null)
      }
    },
    [enabled, alertBusyId, fetchMonitoring, fetchAnalytics, onUnauthorized],
  )

  const resolveAlert = useCallback(
    async (alertId) => {
      if (!enabled || alertBusyId) return { ok: false }
      setAlertBusyId(alertId)
      setAlertActionError('')
      try {
        await resolveBackendAlert(alertId)
        await Promise.all([
          fetchMonitoring({ isBackground: true }),
          fetchAnalytics(undefined, { isBackground: true }),
          onRefreshDevices ? onRefreshDevices({ silent: true }) : Promise.resolve(),
        ])
        return { ok: true }
      } catch (err) {
        if (err?.status === 401) {
          onUnauthorized?.()
        }
        const msg = err?.message || 'Could not resolve alert.'
        setAlertActionError(msg)
        return { ok: false, error: msg }
      } finally {
        setAlertBusyId(null)
      }
    },
    [enabled, alertBusyId, fetchMonitoring, fetchAnalytics, onRefreshDevices, onUnauthorized],
  )

  const monitoringState = useMemo(
    () =>
      deriveMonitoringState({
        backendError: Boolean(monitoringError),
        health,
        telemetrySummary,
        loading: monitoringLoading,
      }),
    [monitoringError, health, telemetrySummary, monitoringLoading],
  )

  // Combined view list used by Overview/Topbar/Drawer (unresolved always available + loaded page)
  const allLoadedAlerts = useMemo(
    () => mergeAlertPages(unresolvedAlerts, pagedAlerts),
    [unresolvedAlerts, pagedAlerts],
  )

  const alertHasMore = enabled && pagedAlerts.length < alertTotal

  return {
    health,
    telemetrySummary,
    monitoringState,
    alerts: enabled ? allLoadedAlerts : [],
    unresolvedAlerts: enabled ? unresolvedAlerts : [],
    pagedAlerts: enabled ? pagedAlerts : [],
    alertTotal: enabled ? alertTotal : 0,
    alertHasMore,
    alertFilters,
    loadingAlertsPage: enabled && loadingAlertsPage,
    loadingMoreAlerts: enabled && loadingMoreAlerts,
    alertSummary: enabled ? alertSummary : null,
    analytics: enabled ? analytics : null,
    analyticsParams,
    lastUpdatedAt: enabled ? lastUpdatedAt : null,
    monitoringLoading: enabled && monitoringLoading,
    analyticsLoading: enabled && analyticsLoading,
    monitoringError: enabled ? monitoringError : '',
    analyticsError: enabled ? analyticsError : '',
    alertBusyId: enabled ? alertBusyId : null,
    alertActionError: enabled ? alertActionError : '',
    alertNotification: enabled ? alertNotification : null,
    dismissAlertNotification,
    updateAnalyticsParams,
    updateAlertFilters,
    loadMoreAlerts,
    refreshMonitoring: () => fetchMonitoring({ isBackground: false }),
    refreshAnalytics: () => fetchAnalytics(undefined, { isBackground: false }),
    acknowledgeAlert,
    resolveAlert,
  }
}
