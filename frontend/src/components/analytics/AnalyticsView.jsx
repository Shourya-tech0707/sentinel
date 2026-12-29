import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePreferences } from '../../context/PreferencesContext.jsx'
import {
  ANALYTICS_TIME_RANGES,
  buildActivityHeatmap,
  buildActivitySeries,
  buildDeviceHealthBreakdown,
  buildMostAffectedDevices,
  buildRiskTrendSeries,
  buildThreatDistribution,
  computePercentDelta,
  EVENT_CATEGORY_META,
  exportEventsToCsv,
  filterAnalyticsEvents,
  filterAnalyticsIncidents,
  normalizeAnalyticsEvent,
  resolveTimeWindow,
} from '../../data/analyticsHelpers.js'
import { exportIncidentsToCsv, INCIDENT_RISK_META } from '../../data/dashboardData.js'
import '../../styles/analytics.css'
import SentinelLogo from '../SentinelLogo.jsx'
import ActivityHeatmap from './ActivityHeatmap.jsx'
import ActivityHistoryTable from './ActivityHistoryTable.jsx'
import {
  DeviceHealthCharts,
  MostAffectedDevicesChart,
  NetworkActivityChart,
  RiskTrendChart,
  ThreatDistributionChart,
} from './AnalyticsCharts.jsx'
import EventDetailsDrawer from './EventDetailsDrawer.jsx'

const DEFAULT_FILTERS = {
  range: '24h',
  customStart: '',
  customEnd: '',
  deviceId: 'all',
  deviceType: 'all',
  location: 'all',
  risk: 'all',
  category: 'all',
}

function DeltaPill({ delta }) {
  if (delta === null) {
    return <span className="anl-kpi__delta anl-kpi__delta--na">No prior baseline</span>
  }
  const dir = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
  return (
    <span className={`anl-kpi__delta anl-kpi__delta--${dir}`}>
      {delta > 0 ? `+${delta}%` : `${delta}%`} vs prev. period
    </span>
  )
}

function AnalyticsView({
  devices,
  alerts,
  analyticsEvents,
  isBackendMode = false,
  backendAnalytics = null,
  backendAnalyticsError = '',
  onBackendFilterChange,
  hasSampleHistory,
  onLoadSampleHistory,
  onClearSampleHistory,
  onInvestigateIncident,
}) {
  const { t } = usePreferences()
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [drawerPayload, setDrawerPayload] = useState(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [reportGeneratedAt] = useState(() => new Date().toLocaleString())
  const exportWrapRef = useRef(null)

  useEffect(() => {
    if (!exportOpen) return undefined
    const onPointerDown = (e) => {
      if (exportWrapRef.current && !exportWrapRef.current.contains(e.target)) {
        setExportOpen(false)
      }
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setExportOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [exportOpen])

  const deviceMap = useMemo(() => {
    const map = {}
    devices.forEach((d) => {
      map[d.id] = d
    })
    return map
  }, [devices])

  const normalizedEvents = useMemo(
    () => analyticsEvents.map((e) => normalizeAnalyticsEvent(e, deviceMap)),
    [analyticsEvents, deviceMap],
  )

  const filterOptions = useMemo(() => {
    const devOptionsMap = new Map()
    const types = new Set()
    const locations = new Set()

    devices.forEach((d) => {
      devOptionsMap.set(d.id, `${d.name} (${d.code})`)
      if (d.deviceType || d.type) types.add(d.deviceType || d.type)
      if (d.zone) locations.add(d.zone)
    })
    normalizedEvents.forEach((e) => {
      if (e.deviceId && !devOptionsMap.has(e.deviceId)) {
        devOptionsMap.set(e.deviceId, `${e.deviceName} (${e.deviceCode}) · Removed`)
      }
      if (e.deviceType) types.add(e.deviceType)
      if (e.zone) locations.add(e.zone)
    })

    return {
      devices: Array.from(devOptionsMap.entries()).map(([id, label]) => ({ id, label })),
      types: Array.from(types).sort(),
      locations: Array.from(locations).sort(),
    }
  }, [devices, normalizedEvents])

  const windowBounds = useMemo(
    () => resolveTimeWindow(filters.range, filters.customStart, filters.customEnd),
    [filters.range, filters.customStart, filters.customEnd],
  )

  const prevWindowBounds = useMemo(
    () => ({
      startMs: windowBounds.prevStartMs,
      endMs: windowBounds.prevEndMs,
    }),
    [windowBounds],
  )

  const filteredEvents = useMemo(
    () => filterAnalyticsEvents(normalizedEvents, filters, windowBounds),
    [normalizedEvents, filters, windowBounds],
  )

  const prevEvents = useMemo(
    () => filterAnalyticsEvents(normalizedEvents, filters, prevWindowBounds),
    [normalizedEvents, filters, prevWindowBounds],
  )

  const filteredIncidents = useMemo(
    () => filterAnalyticsIncidents(alerts, filters, windowBounds, deviceMap),
    [alerts, filters, windowBounds, deviceMap],
  )

  const prevIncidents = useMemo(
    () => filterAnalyticsIncidents(alerts, filters, prevWindowBounds, deviceMap),
    [alerts, filters, prevWindowBounds, deviceMap],
  )

  const kpis = useMemo(() => {
    const totalEvents = filteredEvents.length
    const prevTotalEvents = prevEvents.length
    const suspicious = filteredEvents.filter((e) => e.kind === 'suspicious').length
    const prevSuspicious = prevEvents.filter((e) => e.kind === 'suspicious').length
    const activeInc = filteredIncidents.filter((i) => i.status !== 'Resolved').length
    const prevActiveInc = prevIncidents.filter((i) => i.status !== 'Resolved').length
    const resolvedInc = filteredIncidents.filter((i) => i.status === 'Resolved').length
    const prevResolvedInc = prevIncidents.filter((i) => i.status === 'Resolved').length
    const attentionDevices = devices.filter(
      (d) =>
        d.health !== 'healthy' ||
        d.securityRisk !== 'low' ||
        d.isolated ||
        d.operationalStatus === 'offline',
    ).length

    return {
      totalEvents,
      totalDelta: computePercentDelta(totalEvents, prevTotalEvents),
      suspicious,
      suspiciousDelta: computePercentDelta(suspicious, prevSuspicious),
      activeInc,
      activeIncDelta: computePercentDelta(activeInc, prevActiveInc),
      resolvedInc,
      resolvedIncDelta: computePercentDelta(resolvedInc, prevResolvedInc),
      attentionDevices,
    }
  }, [filteredEvents, prevEvents, filteredIncidents, prevIncidents, devices])

  const activitySeries = useMemo(
    () => buildActivitySeries(filteredEvents, windowBounds, filters.range),
    [filteredEvents, windowBounds, filters.range],
  )

  const riskTrendSeries = useMemo(
    () => buildRiskTrendSeries(filteredIncidents, windowBounds, filters.range),
    [filteredIncidents, windowBounds, filters.range],
  )

  const threatDistribution = useMemo(
    () => buildThreatDistribution(filteredIncidents),
    [filteredIncidents],
  )

  const healthBreakdown = useMemo(
    () => buildDeviceHealthBreakdown(devices),
    [devices],
  )

  const affectedDevices = useMemo(
    () => buildMostAffectedDevices(filteredIncidents),
    [filteredIncidents],
  )

  const heatmap = useMemo(
    () => buildActivityHeatmap(filteredEvents),
    [filteredEvents],
  )

  const hasCustomFilters =
    filters.range !== '24h' ||
    filters.deviceId !== 'all' ||
    filters.deviceType !== 'all' ||
    filters.location !== 'all' ||
    filters.risk !== 'all' ||
    filters.category !== 'all'

  // Push filter SPECIFICATION (not frozen timestamps) to backend hook so
  // rolling time windows advance on every 20s poll and custom ranges stay fixed.
  useEffect(() => {
    if (!isBackendMode || !onBackendFilterChange) return
    const buckets = filters.range === '1h' || filters.range === '24h' ? 12 : 14
    onBackendFilterChange({
      range: filters.range,
      customStart: filters.customStart,
      customEnd: filters.customEnd,
      deviceId: filters.deviceId,
      deviceType: filters.deviceType,
      location: filters.location,
      riskLevel: filters.risk === 'all' ? 'all' : filters.risk.toLowerCase(),
      buckets,
    })
  }, [
    isBackendMode,
    onBackendFilterChange,
    filters.range,
    filters.customStart,
    filters.customEnd,
    filters.deviceId,
    filters.deviceType,
    filters.location,
    filters.risk,
  ])

  // Authoritative backend-aggregated KPIs & chart series (never page-1 truncated!)
  const backendDerived = useMemo(() => {
    if (!isBackendMode || !backendAnalytics) return null
    const ba = backendAnalytics
    const formatBucketLabel = (isoStart, isoEnd) => {
      const s = Date.parse(isoStart)
      const e = Date.parse(isoEnd)
      const durMs = Math.max(1000, (Number.isFinite(e) ? e : s) - s)
      const d = new Date(s)
      if (durMs <= 6 * 60 * 60 * 1000) {
        return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      }
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    }

    const bSeries = (ba.time_series || []).map((b, idx) => ({
      index: idx,
      label: formatBucketLabel(b.start_time, b.end_time),
      normal: b.normal || 0,
      suspicious: b.suspicious || 0,
      unavailable: b.unavailable || 0,
      total: (b.normal || 0) + (b.suspicious || 0) + (b.unavailable || 0),
      incidents: b.alerts || 0,
      score: 0,
      events: [],
    }))

    const sev = ba.alert_severity || {}
    const threatDist = [
      { name: 'High', value: sev.high || 0, color: '#EA580C' },
      { name: 'Medium', value: sev.medium || 0, color: '#D97706' },
      { name: 'Low', value: sev.low || 0, color: '#0066FF' },
    ]

    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const hmRaw = Array.isArray(ba.heatmap) ? ba.heatmap : []
    let maxCount = 0
    let hasAnyData = false
    const hmRows = dayLabels.map((dayLabel, dIdx) => {
      const rowArr = Array.isArray(hmRaw[dIdx]) ? hmRaw[dIdx] : []
      const cells = Array.from({ length: 24 }, (_, hour) => {
        const total = Number(rowArr[hour] || 0)
        if (total > maxCount) maxCount = total
        if (total > 0) hasAnyData = true
        return { dayLabel, hour, total, hasData: hasAnyData || total > 0 || (ba.total_readings || 0) > 0 }
      })
      return { dayLabel, cells }
    })

    const affected = (ba.affected_devices || []).map((d) => ({
      deviceId: d.device_id,
      name: d.device_name,
      code: d.device_id,
      count: d.alert_count,
      highestRisk: d.high_count > 0 ? 'High' : d.medium_count > 0 ? 'Medium' : 'Low',
      anomalousReadings: d.anomalous_readings || 0,
    }))

    const recentEvts = (ba.recent_activity || []).map((item) => ({
      id: item.event_id,
      deviceId: item.device_id,
      deviceName: item.device_name,
      deviceCode: item.device_id,
      deviceType: item.device_type,
      zone: item.location,
      category: item.anomaly_detected === true ? 'security' : 'telemetry',
      kind: item.anomaly_detected === true ? 'suspicious' : 'normal',
      label:
        item.anomaly_detected === null || item.detection_method === 'unavailable'
          ? 'Reading received (Analysis unavailable)'
          : item.anomaly_detected
            ? 'Unusual reading flagged'
            : 'Normal telemetry reading',
      description: item.explanation,
      timestampMs: Date.parse(item.received_at) || Date.now(),
      risk: item.anomaly_detected === true ? 'Medium' : null,
      isSample: false,
    }))

    const attentionDevices = devices.filter(
      (d) =>
        d.health === 'warning' ||
        d.health === 'fault' ||
        d.securityRisk === 'medium' ||
        d.securityRisk === 'high' ||
        d.operationalStatus === 'offline',
    ).length

    return {
      kpis: {
        totalEvents: ba.total_readings || 0,
        totalDelta: computePercentDelta(ba.total_readings || 0, ba.prev_total_readings || 0),
        suspicious: ba.anomalous_readings || 0,
        suspiciousDelta: computePercentDelta(ba.anomalous_readings || 0, ba.prev_anomalous_readings || 0),
        activeInc: (ba.active_alerts || 0) + (ba.acknowledged_alerts || 0),
        activeIncDelta: computePercentDelta(
          (ba.active_alerts || 0) + (ba.acknowledged_alerts || 0),
          ba.prev_active_alerts || 0,
        ),
        resolvedInc: ba.resolved_alerts || 0,
        resolvedIncDelta: computePercentDelta(ba.resolved_alerts || 0, ba.prev_resolved_alerts || 0),
        unavailableReadings: ba.unavailable_readings || 0,
        attentionDevices,
      },
      activitySeries: bSeries,
      riskTrendSeries: bSeries,
      threatDistribution: threatDist,
      totalIncidents: ba.total_alerts || 0,
      affectedDevices: affected,
      heatmap: { rows: hmRows, maxCount, hasAnyData },
      events: recentEvts,
    }
  }, [isBackendMode, backendAnalytics, devices])

  const effectiveKpis = backendDerived ? backendDerived.kpis : kpis
  const effectiveActivitySeries = backendDerived ? backendDerived.activitySeries : activitySeries
  const effectiveRiskSeries = backendDerived ? backendDerived.riskTrendSeries : riskTrendSeries
  const effectiveThreatDist = backendDerived ? backendDerived.threatDistribution : threatDistribution
  const effectiveTotalIncidents = backendDerived ? backendDerived.totalIncidents : filteredIncidents.length
  const effectiveAffected = backendDerived ? backendDerived.affectedDevices : affectedDevices
  const effectiveHeatmap = backendDerived ? backendDerived.heatmap : heatmap
  const effectiveEvents = backendDerived ? backendDerived.events : filteredEvents

  const updateFilter = useCallback((key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }, [])

  const resetFilters = useCallback(() => setFilters(DEFAULT_FILTERS), [])

  const handleSelectSpike = useCallback((bucket) => {
    setDrawerPayload({
      mode: 'spike',
      kicker: 'ACTIVITY SPIKE',
      title: `${bucket.label} (${bucket.events.length} events)`,
      subtitle: `${bucket.normal} normal · ${bucket.suspicious} suspicious simulated records`,
      events: [...bucket.events].sort((a, b) => b.timestampMs - a.timestampMs),
    })
  }, [])

  const handleSelectSeverity = useCallback(
    (risk) => {
      const matching = filteredIncidents.filter((inc) => inc.risk === risk)
      setDrawerPayload({
        mode: 'incidents',
        kicker: 'PRIORITY DRILL-DOWN',
        title: `${INCIDENT_RISK_META[risk]?.label || risk} (${matching.length})`,
        subtitle: `Window: ${windowBounds.label}`,
        incidents: matching,
      })
    },
    [filteredIncidents, windowBounds.label],
  )

  const handleSelectAffectedDevice = useCallback(
    (deviceId, deviceName) => {
      const matching = filteredIncidents.filter((inc) => inc.deviceId === deviceId)
      setDrawerPayload({
        mode: 'incidents',
        kicker: 'DEVICE ALERTS',
        title: `${deviceName} (${matching.length})`,
        subtitle: `Recorded alerts in ${windowBounds.label}`,
        incidents: matching,
      })
    },
    [filteredIncidents, windowBounds.label],
  )

  const handleSelectEvent = useCallback((evt) => {
    setDrawerPayload({
      mode: 'event',
      kicker: EVENT_CATEGORY_META[evt.category]?.label || 'EVENT',
      title: evt.label || evt.description,
      subtitle: `${evt.deviceName} (${evt.deviceCode})`,
      event: evt,
    })
  }, [])

  const handlePrintReport = () => {
    setExportOpen(false)
    window.setTimeout(() => window.print(), 120)
  }

  return (
    <div className="anl-page">
      {/* Printable Report Header (visible ONLY during Print / Save as PDF) */}
      <div className="anl-print-header">
        <div className="anl-print-brand">
          <SentinelLogo size={38} animated={false} />
          <div>
            <h1>
              {isBackendMode
                ? 'SENTINEL — Account Analytics Report'
                : 'SENTINEL — Simulated Analytics Report'}
            </h1>
            <p>
              {isBackendMode
                ? 'AI-Powered IoT Security Monitoring Platform (Registered Account)'
                : 'AI-Powered IoT Security Monitoring Platform (Frontend Demo)'}
            </p>
          </div>
        </div>
        <div className="anl-print-meta">
          <span>Generated: {reportGeneratedAt}</span>
          <span>Period: {windowBounds.label}</span>
          <span>
            Events: {effectiveKpis.totalEvents} · Unresolved Alerts: {effectiveKpis.activeInc} ·
            Resolved: {effectiveKpis.resolvedInc}
          </span>
        </div>
      </div>

      {/* Global Analytics Controls & Report Actions */}
      <div className="anl-topbar">
        <div className="anl-range-pills" role="tablist" aria-label="Select analytics time range">
          {ANALYTICS_TIME_RANGES.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={filters.range === opt.value}
              className={`anl-range-pill ${filters.range === opt.value ? 'is-active' : ''}`.trim()}
              onClick={() => updateFilter('range', opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="anl-topbar__right">
          {!isBackendMode &&
            (hasSampleHistory ? (
              <button
                type="button"
                className="anl-ghost-btn"
                onClick={onClearSampleHistory}
              >
                Remove Sample History
              </button>
            ) : (
              <button
                type="button"
                className="anl-ghost-btn anl-ghost-btn--accent"
                onClick={onLoadSampleHistory}
              >
                Load Sample History (30d)
              </button>
            ))}

          <div className="anl-export-wrap" ref={exportWrapRef}>
            <button
              type="button"
              className="anl-primary-btn"
              onClick={() => setExportOpen((prev) => !prev)}
              aria-expanded={exportOpen}
            >
              {t('anl.exportReport')} ▾
            </button>

            {exportOpen && (
              <div className="anl-export-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    exportEventsToCsv(filteredEvents, `sentinel-events-${filters.range}.csv`)
                    setExportOpen(false)
                  }}
                >
                  Export Filtered Events (CSV)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    exportIncidentsToCsv(
                      filteredIncidents,
                      `sentinel-incidents-${filters.range}.csv`,
                    )
                    setExportOpen(false)
                  }}
                >
                  Export Filtered Incidents (CSV)
                </button>
                <button type="button" role="menuitem" onClick={handlePrintReport}>
                  Printable Report / Save as PDF
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Custom Date Range + Shared Dimension Filters */}
      <div className="anl-filter-bar">
        {filters.range === 'custom' && (
          <div className="anl-custom-dates">
            <label>
              From
              <input
                type="date"
                value={filters.customStart}
                onChange={(e) => updateFilter('customStart', e.target.value)}
              />
            </label>
            <label>
              To
              <input
                type="date"
                value={filters.customEnd}
                onChange={(e) => updateFilter('customEnd', e.target.value)}
              />
            </label>
          </div>
        )}

        <select
          className="anl-select"
          value={filters.deviceId}
          onChange={(e) => updateFilter('deviceId', e.target.value)}
          aria-label="Filter by device"
        >
          <option value="all">All Devices</option>
          {filterOptions.devices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>

        <select
          className="anl-select"
          value={filters.deviceType}
          onChange={(e) => updateFilter('deviceType', e.target.value)}
          aria-label="Filter by device type"
        >
          <option value="all">All Device Types</option>
          {filterOptions.types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <select
          className="anl-select"
          value={filters.location}
          onChange={(e) => updateFilter('location', e.target.value)}
          aria-label="Filter by location"
        >
          <option value="all">All Locations</option>
          {filterOptions.locations.map((loc) => (
            <option key={loc} value={loc}>
              {loc}
            </option>
          ))}
        </select>

        <select
          className="anl-select"
          value={filters.risk}
          onChange={(e) => updateFilter('risk', e.target.value)}
          aria-label="Filter by priority level"
        >
          <option value="all">All Priorities</option>
          <option value="Low">Information</option>
          <option value="Medium">Needs attention</option>
          <option value="High">High priority</option>
          <option value="Critical">Immediate action required</option>
        </select>

        <select
          className="anl-select"
          value={filters.category}
          onChange={(e) => updateFilter('category', e.target.value)}
          aria-label="Filter by event category"
        >
          <option value="all">All Categories</option>
          {Object.entries(EVENT_CATEGORY_META).map(([key, meta]) => (
            <option key={key} value={key}>
              {meta.label}
            </option>
          ))}
        </select>

        {hasCustomFilters && (
          <button type="button" className="anl-reset-btn" onClick={resetFilters}>
            {t('anl.resetFilters')}
          </button>
        )}
      </div>

      {isBackendMode && backendAnalyticsError && (
        <div className="b11-inline-error" role="alert">
          {backendAnalyticsError}
        </div>
      )}

      {isBackendMode && effectiveKpis.unavailableReadings > 0 && (
        <div className="anl-sample-banner">
          <strong>AI Analysis Notice:</strong> {effectiveKpis.unavailableReadings} reading(s) in
          this window have unavailable model predictions and are kept separate from normal
          readings.
        </div>
      )}

      {hasSampleHistory && (
        <div className="anl-sample-banner">
          <strong>Sample History Active:</strong> Clearly labelled 30-day demonstration records are
          included alongside your simulated device events.
        </div>
      )}

      {/* 5 Overview Summary Cards */}
      <div className="anl-kpi-grid">
        <button
          type="button"
          className="anl-kpi"
          onClick={() => updateFilter('category', 'all')}
        >
          <span className="anl-kpi__label">
            {isBackendMode ? 'Total Readings' : 'Total Recorded Events'}
          </span>
          <strong className="anl-kpi__value">{effectiveKpis.totalEvents}</strong>
          <DeltaPill delta={effectiveKpis.totalDelta} />
        </button>

        <button
          type="button"
          className="anl-kpi anl-kpi--warn"
          onClick={() => updateFilter('category', 'security')}
        >
          <span className="anl-kpi__label">
            {isBackendMode ? 'Unusual Readings' : 'Suspicious Events'}
          </span>
          <strong className="anl-kpi__value">{effectiveKpis.suspicious}</strong>
          <DeltaPill delta={effectiveKpis.suspiciousDelta} />
        </button>

        <button
          type="button"
          className="anl-kpi anl-kpi--alert"
          onClick={() =>
            setDrawerPayload({
              mode: 'incidents',
              kicker: 'UNRESOLVED ALERTS',
              title: `Unresolved Alerts (${effectiveKpis.activeInc})`,
              subtitle: `Window: ${windowBounds.label}`,
              incidents: filteredIncidents.filter((i) => i.status !== 'Resolved'),
            })
          }
        >
          <span className="anl-kpi__label">
            {isBackendMode ? 'Unresolved Alerts' : 'Active Alerts'}
          </span>
          <strong className="anl-kpi__value">{effectiveKpis.activeInc}</strong>
          <DeltaPill delta={effectiveKpis.activeIncDelta} />
        </button>

        <button
          type="button"
          className="anl-kpi anl-kpi--ok"
          onClick={() =>
            setDrawerPayload({
              mode: 'incidents',
              kicker: 'RESOLVED ALERTS',
              title: `Resolved Alerts (${effectiveKpis.resolvedInc})`,
              subtitle: `Window: ${windowBounds.label}`,
              incidents: filteredIncidents.filter((i) => i.status === 'Resolved'),
            })
          }
        >
          <span className="anl-kpi__label">Resolved Alerts</span>
          <strong className="anl-kpi__value">{effectiveKpis.resolvedInc}</strong>
          <DeltaPill delta={effectiveKpis.resolvedIncDelta} />
        </button>

        <div className="anl-kpi anl-kpi--info">
          <span className="anl-kpi__label">Devices Needing Attention</span>
          <strong className="anl-kpi__value">{effectiveKpis.attentionDevices}</strong>
          <span className="anl-kpi__delta anl-kpi__delta--na">
            Current snapshot ({devices.length} total)
          </span>
        </div>
      </div>

      {/* Main Responsive Analytics Grid */}
      <div className="anl-grid">
        <NetworkActivityChart
          series={effectiveActivitySeries}
          isBackendMode={isBackendMode}
          onSelectSpike={handleSelectSpike}
          hasOpenOverlay={Boolean(drawerPayload)}
        />

        <ThreatDistributionChart
          data={effectiveThreatDist}
          totalIncidents={effectiveTotalIncidents}
          isBackendMode={isBackendMode}
          onSelectSeverity={handleSelectSeverity}
        />

        <DeviceHealthCharts breakdown={healthBreakdown} isBackendMode={isBackendMode} />

        <MostAffectedDevicesChart
          items={effectiveAffected}
          isBackendMode={isBackendMode}
          onSelectDevice={handleSelectAffectedDevice}
        />

        <RiskTrendChart series={effectiveRiskSeries} isBackendMode={isBackendMode} />

        <ActivityHeatmap heatmap={effectiveHeatmap} isBackendMode={isBackendMode} />

        <ActivityHistoryTable
          events={effectiveEvents}
          isBackendMode={isBackendMode}
          onSelectEvent={handleSelectEvent}
        />
      </div>

      <p className="anl-print-disclaimer">
        {isBackendMode
          ? 'Note: Counts reflect SQLite-aggregated records belonging to your authenticated account across the full selected time window (never truncated to page 1). Unavailable AI predictions are tracked separately from normal readings.'
          : 'Disclaimer: All charts, counts, risk indicators, and event records in this report are frontend-only simulated data stored locally per demo profile. No real IoT devices, MQTT brokers, or machine learning models were involved.'}
      </p>

      <EventDetailsDrawer
        payload={drawerPayload}
        onClose={() => setDrawerPayload(null)}
        onInvestigateIncident={(incId) => {
          setDrawerPayload(null)
          onInvestigateIncident?.(incId)
        }}
      />
    </div>
  )
}

export default AnalyticsView