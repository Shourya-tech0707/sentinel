import { useMemo, useState } from 'react'
import { usePreferences } from '../../context/PreferencesContext.jsx'
import {
  formatRelativeTime,
  INCIDENT_RISK_META,
  INCIDENT_STATUS_META,
  sortAlertsByPriority,
} from '../../data/dashboardData.js'
import { DashboardIcon } from './DashboardIcons.jsx'

function formatFullDate(iso) {
  if (!iso) return '—'
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return '—'
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function mapApiStatusToTab(status) {
  if (!status || status === 'unresolved') return 'active'
  if (status === 'active') return 'open'
  return status
}

function SecurityAlertsView({
  alerts,
  devices = [],
  isBackendMode = false,
  monitoringState = null,
  alertSummary = null,
  alertFilters = null,
  alertTotal = 0,
  alertHasMore = false,
  loadingPage = false,
  loadingMore = false,
  busyAlertId = null,
  actionError = '',
  onFilterChange,
  onLoadMore,
  onSelectIncident,
  onViewDevice,
  onAcknowledge,
  onResolve,
}) {
  const { t } = usePreferences()
  const [localFilter, setLocalFilter] = useState('active')
  const [localRiskFilter, setLocalRiskFilter] = useState('all')
  const [localDeviceFilter, setLocalDeviceFilter] = useState('all')
  const [search, setSearch] = useState('')

  // In backend mode, derive filter controls directly from hook state so navigating
  // away from and returning to Alerts always stays 100% synchronized.
  const filter = isBackendMode && alertFilters ? mapApiStatusToTab(alertFilters.status) : localFilter
  const riskFilter = isBackendMode && alertFilters ? alertFilters.riskLevel || 'all' : localRiskFilter
  const deviceFilter = isBackendMode && alertFilters ? alertFilters.deviceId || 'all' : localDeviceFilter

  const pushServerFilters = (nextStatus, nextRisk, nextDevice) => {
    if (!isBackendMode || !onFilterChange) return
    const apiStatus = nextStatus === 'active' ? 'unresolved' : nextStatus
    onFilterChange({
      status: apiStatus,
      riskLevel: nextRisk,
      deviceId: nextDevice,
    })
  }

  const handleStatusChange = (nextStatus) => {
    setLocalFilter(nextStatus)
    pushServerFilters(nextStatus, riskFilter, deviceFilter)
  }

  const handleRiskChange = (nextRisk) => {
    setLocalRiskFilter(nextRisk)
    pushServerFilters(filter, nextRisk, deviceFilter)
  }

  const handleDeviceChange = (nextDevice) => {
    setLocalDeviceFilter(nextDevice)
    pushServerFilters(filter, riskFilter, nextDevice)
  }

  const visibleAlerts = useMemo(() => {
    const q = search.trim().toLowerCase()
    const sorted = sortAlertsByPriority(alerts)
    return sorted.filter((a) => {
      if (!isBackendMode) {
        if (filter === 'active' && a.status === 'Resolved') return false
        if (filter === 'open' && a.status !== 'Open') return false
        if (filter === 'acknowledged' && a.status !== 'Acknowledged') return false
        if (filter === 'resolved' && a.status !== 'Resolved') return false
        if (riskFilter !== 'all' && (a.riskLevel || a.risk?.toLowerCase()) !== riskFilter) {
          return false
        }
        if (deviceFilter !== 'all' && a.deviceId !== deviceFilter) return false
      }
      if (q) {
        const hay = `${a.incidentId} ${a.deviceName} ${a.title} ${a.description} ${a.recommendation}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [alerts, isBackendMode, filter, riskFilter, deviceFilter, search])

  const openOnlyCount = isBackendMode && alertSummary
    ? alertSummary.active_alerts
    : alerts.filter((a) => a.status === 'Open').length
  const acknowledgedCount = isBackendMode && alertSummary
    ? alertSummary.acknowledged_alerts
    : alerts.filter((a) => a.status === 'Acknowledged').length
  const unresolvedCount = openOnlyCount + acknowledgedCount
  const resolvedCount = isBackendMode && alertSummary
    ? alertSummary.resolved_alerts
    : alerts.filter((a) => a.status === 'Resolved').length
  const totalCount = isBackendMode && alertSummary
    ? alertSummary.total_alerts
    : alerts.length

  return (
    <div className="simple-alerts-page">
      {actionError && (
        <div className="b11-inline-error" role="alert">
          {actionError}
        </div>
      )}

      <div className="simple-filter-bar">
        <div className="simple-date-tabs" role="tablist" aria-label={t('page.alerts')}>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'active'}
            className={`simple-date-tab ${filter === 'active' ? 'is-active' : ''}`.trim()}
            onClick={() => handleStatusChange('active')}
          >
            Unresolved ({unresolvedCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'open'}
            className={`simple-date-tab ${filter === 'open' ? 'is-active' : ''}`.trim()}
            onClick={() => handleStatusChange('open')}
          >
            Active ({openOnlyCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'acknowledged'}
            className={`simple-date-tab ${filter === 'acknowledged' ? 'is-active' : ''}`.trim()}
            onClick={() => handleStatusChange('acknowledged')}
          >
            Acknowledged ({acknowledgedCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'resolved'}
            className={`simple-date-tab ${filter === 'resolved' ? 'is-active' : ''}`.trim()}
            onClick={() => handleStatusChange('resolved')}
          >
            {t('alerts.resolved')} ({resolvedCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className={`simple-date-tab ${filter === 'all' ? 'is-active' : ''}`.trim()}
            onClick={() => handleStatusChange('all')}
          >
            {t('alerts.all')} ({totalCount})
          </button>
        </div>

        <div className="b11-alert-filters">
          <select
            className="anl-select"
            value={riskFilter}
            onChange={(e) => handleRiskChange(e.target.value)}
            aria-label="Filter alerts by risk level"
          >
            <option value="all">All Risk Levels</option>
            <option value="high">High Risk</option>
            <option value="medium">Medium Risk</option>
            <option value="low">Low Risk</option>
          </select>

          <select
            className="anl-select"
            value={deviceFilter}
            onChange={(e) => handleDeviceChange(e.target.value)}
            aria-label="Filter alerts by device"
          >
            <option value="all">All Devices</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.code})
              </option>
            ))}
          </select>

          <input
            type="search"
            className="simple-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('alerts.searchPlaceholder')}
            aria-label={t('alerts.searchPlaceholder')}
          />
        </div>
      </div>

      {loadingPage && visibleAlerts.length === 0 ? (
        <section className="dash-card simple-empty">
          <p>Loading security alerts…</p>
        </section>
      ) : visibleAlerts.length === 0 ? (
        <section className="dash-card simple-empty">
          <DashboardIcon name={isBackendMode && !monitoringState?.isHealthy ? 'alerts' : 'check'} size={32} />
          <h3>
            {isBackendMode
              ? 'No security alerts matching this view.'
              : t('alerts.allClearTitle')}
          </h3>
          <p>
            {isBackendMode
              ? monitoringState?.isHealthy
                ? 'Active monitoring is running. No matching alerts have been triggered.'
                : monitoringState?.detail || 'Monitoring data is not available yet.'
              : t('alerts.allClearSub')}
          </p>
        </section>
      ) : (
        <div className="simple-alert-stack">
          {visibleAlerts.map((alert) => {
            const riskMeta = INCIDENT_RISK_META[alert.risk] || INCIDENT_RISK_META.Medium
            const statusMeta = INCIDENT_STATUS_META[alert.status] || INCIDENT_STATUS_META.Open
            const isBusy = busyAlertId === alert.id

            return (
              <article
                key={alert.id}
                className="simple-alert-card simple-alert-card--wide"
                style={{ '--alert-color': riskMeta.color }}
              >
                <div className="simple-alert-card__top">
                  <div className="b11-alert-card__lead">
                    <span className="dev-card__id">{alert.incidentId}</span>
                    <span
                      className="simple-priority-badge"
                      style={{
                        color: riskMeta.color,
                        background: riskMeta.softBg,
                        borderColor: riskMeta.border,
                      }}
                    >
                      <DashboardIcon name="alerts" size={15} />
                      {t(`risk.${alert.risk}`, riskMeta.label)}
                    </span>
                  </div>

                  <div className="simple-alert-card__meta-right">
                    <span
                      className="dash-mini-badge"
                      style={{
                        color: statusMeta.color,
                        backgroundColor: statusMeta.softBg,
                      }}
                    >
                      {t(`status.${alert.status}`, statusMeta.label)}
                    </span>
                    <span className="simple-alert-card__time">
                      {formatRelativeTime(alert.timestampMs)}
                    </span>
                  </div>
                </div>

                <h3 className="simple-alert-card__device">{alert.deviceName}</h3>
                <p className="simple-alert-card__what">{alert.description}</p>
                <p className="simple-alert-card__todo">
                  <strong>{t('overview.whatToDo')}</strong> {alert.recommendation}
                </p>

                {alert.isBackendAlert && (
                  <div className="b11-alert-meta-row">
                    <span>First detected: <strong>{formatFullDate(alert.timestamp)}</strong></span>
                    <span>Last detected: <strong>{formatFullDate(alert.lastSeenAt)}</strong></span>
                    <span>Occurrences: <strong>{alert.occurrenceCount}</strong></span>
                  </div>
                )}

                <div className="simple-alert-card__actions">
                  <button
                    type="button"
                    className="dash-action-btn dash-action-btn--primary"
                    onClick={() => onViewDevice?.(alert.deviceId)}
                  >
                    {t('overview.viewDevice')}
                  </button>
                  {onSelectIncident && (
                    <button
                      type="button"
                      className="dash-action-btn"
                      onClick={() => onSelectIncident(alert.id)}
                    >
                      Investigate
                    </button>
                  )}
                  {alert.status === 'Open' && onAcknowledge && (
                    <button
                      type="button"
                      className="dash-action-btn"
                      disabled={isBusy}
                      onClick={() => onAcknowledge(alert.id)}
                    >
                      {isBusy ? 'Saving…' : t('overview.acknowledge')}
                    </button>
                  )}
                  {alert.status !== 'Resolved' && onResolve && (
                    <button
                      type="button"
                      className="dash-action-btn dash-action-btn--success"
                      disabled={isBusy}
                      onClick={() => onResolve(alert.id)}
                    >
                      {isBusy ? 'Saving…' : t('overview.markResolved')}
                    </button>
                  )}
                </div>

                <details className="simple-more-details">
                  <summary>{t('overview.moreDetails')}</summary>
                  <div className="simple-more-details__body">
                    <span>Alert ID: {alert.incidentId}</span>
                    <span>Device code: {alert.deviceCode}</span>
                    <span>Why flagged: {alert.flaggedReason}</span>
                    {alert.isBackendAlert ? (
                      <>
                        <span>Detection method: {alert.detectionMethod}</span>
                        <span>Occurrences: {alert.occurrenceCount}</span>
                      </>
                    ) : (
                      <>
                        <span>Expected: {alert.expectedBehaviour}</span>
                        <span>Observed: {alert.observedBehaviour}</span>
                      </>
                    )}
                    {onSelectIncident && (
                      <button
                        type="button"
                        className="simple-inline-link"
                        onClick={() => onSelectIncident(alert.id)}
                      >
                        {t('overview.openFullRecord')}
                      </button>
                    )}
                  </div>
                </details>
              </article>
            )
          })}

          {isBackendMode && alertTotal > 0 && (
            <div className="b11-alerts-pagination">
              <span className="b11-alerts-pagination__count">
                Showing {alerts.length} of {alertTotal} matching alert(s)
              </span>
              {alertHasMore && onLoadMore && (
                <button
                  type="button"
                  className="dash-action-btn"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                >
                  {loadingMore ? 'Loading more…' : 'Load More Alerts'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default SecurityAlertsView