import { useMemo } from 'react'
import { usePreferences } from '../../context/PreferencesContext.jsx'
import {
  formatRelativeTime,
  INCIDENT_RISK_META,
  sortAlertsByPriority,
} from '../../data/dashboardData.js'
import { DashboardIcon } from './DashboardIcons.jsx'
import DashboardTopology from './DashboardTopology.jsx'

function formatUpdateTime(dateObj) {
  if (!dateObj) return 'Not yet updated'
  return dateObj.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function DashboardOverview({
  summary,
  devices,
  alerts,
  eventLog = [],
  isBackendMode = false,
  loading = false,
  monitoringState = null,
  telemetrySummary = null,
  lastUpdatedAt = null,
  onRefreshMonitoring,
  selectedDeviceId,
  onSelectSection,
  onSelectDevice,
  onAcknowledgeAlert,
  onSelectIncident,
}) {
  const { t } = usePreferences()

  const needsAttentionCount = useMemo(
    () =>
      devices.filter(
        (d) =>
          d.isolated ||
          d.health === 'warning' ||
          d.health === 'fault' ||
          d.securityRisk === 'medium' ||
          d.securityRisk === 'high',
      ).length,
    [devices],
  )

  const priorityAlerts = useMemo(
    () => sortAlertsByPriority(alerts).filter((a) => a.status !== 'Resolved').slice(0, 3),
    [alerts],
  )

  const cards = [
    {
      id: 'total',
      label: t('overview.totalDevices'),
      value: summary.total,
      hint: t('overview.viewMyDevices'),
      target: 'devices',
      icon: 'devices',
      color: '#0066FF',
    },
    {
      id: 'working',
      label: isBackendMode ? 'Online Devices' : t('overview.workingNormally'),
      value: summary.online,
      hint: isBackendMode
        ? monitoringState?.label || 'Check monitoring status'
        : t('overview.healthyConnected'),
      target: 'devices',
      icon: 'check',
      color: isBackendMode && summary.online === 0 ? '#64748B' : '#059669',
    },
    {
      id: 'offline',
      label: t('overview.offlineDevices'),
      value: summary.offline,
      hint: t('overview.turnedOff'),
      target: 'devices',
      icon: 'offline',
      color: '#64748B',
    },
    {
      id: 'attention',
      label: isBackendMode ? 'Active Alerts' : t('overview.needsAttention'),
      value: isBackendMode ? summary.activeAlerts : Math.max(needsAttentionCount, summary.activeAlerts),
      hint: isBackendMode
        ? `${summary.highRiskDevices ?? summary.warnings ?? 0} high-risk device(s)`
        : t('overview.reviewAlerts'),
      target: 'alerts',
      icon: 'alerts',
      color:
        (isBackendMode ? summary.activeAlerts : Math.max(needsAttentionCount, summary.activeAlerts)) > 0
          ? '#D97706'
          : '#059669',
    },
  ]

  const recentActivity = (eventLog || []).slice(0, 6)

  return (
    <div className="dash-overview simple-overview">
      {/* Honest Monitoring Status Strip (Authenticated Account Mode) */}
      {isBackendMode && monitoringState && (
        <section className="b11-status-strip" aria-label="Monitoring service status">
          <div className="b11-status-strip__left">
            <span
              className="b11-status-pill"
              style={{
                color: monitoringState.color,
                backgroundColor: monitoringState.softBg,
                borderColor: monitoringState.border,
              }}
            >
              <span
                className="b11-status-pill__dot"
                style={{ backgroundColor: monitoringState.color }}
                aria-hidden="true"
              />
              {monitoringState.label}
            </span>
            <span className="b11-status-strip__detail">{monitoringState.detail}</span>
          </div>

          <div className="b11-status-strip__right">
            {telemetrySummary && (
              <span className="b11-status-strip__meta">
                {telemetrySummary.total_telemetry_records} reading(s) ·{' '}
                {telemetrySummary.reporting_devices} reporting
              </span>
            )}
            <span className="b11-status-strip__meta">
              Updated: {formatUpdateTime(lastUpdatedAt)}
            </span>
            {onRefreshMonitoring && (
              <button
                type="button"
                className="dash-action-btn"
                onClick={onRefreshMonitoring}
              >
                Refresh
              </button>
            )}
          </div>
        </section>
      )}
      {/* 4 Simple Summary Cards */}
      <div className="dash-kpi-grid">
        {cards.map((card) => (
          <button
            key={card.id}
            type="button"
            className="dash-kpi-card"
            style={{ '--kpi-color': card.color }}
            onClick={() => onSelectSection(card.target)}
          >
            <div className="dash-kpi-card__top">
              <span className="dash-kpi-card__label">{card.label}</span>
              <span className="dash-kpi-card__icon">
                <DashboardIcon name={card.icon} size={19} />
              </span>
            </div>
            <div className="dash-kpi-card__bottom">
              <strong key={`${card.id}-${card.value}`} className="dash-kpi-card__value">
                {card.value}
              </strong>
              <span className="dash-kpi-card__hint">{card.hint} →</span>
            </div>
          </button>
        ))}
      </div>

      {/* Welcoming Empty State for Newly Registered Accounts */}
      {isBackendMode && !loading && devices.length === 0 && (
        <section className="dash-card simple-empty">
          <h2 className="dash-card__title">Welcome to SENTINEL</h2>
          <p className="dash-card__sub">
            Add your first device to begin monitoring. No sample devices or fake alerts are added
            to real accounts.
          </p>
          <button
            type="button"
            className="dash-action-btn dash-action-btn--primary"
            onClick={() => onSelectSection('devices')}
          >
            + Add Device
          </button>
        </section>
      )}

      {/* Prominent Unresolved Alerts Near the Top */}
      {priorityAlerts.length > 0 && (
        <section className="dash-card simple-priority-card" aria-labelledby="priority-alerts-heading">
          <div className="dash-card__header">
            <div>
              <h2 id="priority-alerts-heading" className="dash-card__title">
                {t('overview.importantAlerts')} ({priorityAlerts.length})
              </h2>
              <p className="dash-card__sub">{t('overview.urgentFirst')}</p>
            </div>
            <button
              type="button"
              className="dash-action-btn"
              onClick={() => onSelectSection('alerts')}
            >
              {t('overview.seeAllAlerts')}
            </button>
          </div>

          <div className="simple-alert-grid">
            {priorityAlerts.map((alert) => {
              const riskMeta = INCIDENT_RISK_META[alert.risk] || INCIDENT_RISK_META.Medium
              return (
                <article
                  key={alert.id}
                  className="simple-alert-card"
                  style={{ '--alert-color': riskMeta.color }}
                >
                  <div className="simple-alert-card__top">
                    <span
                      className="simple-priority-badge"
                      style={{
                        color: riskMeta.color,
                        background: riskMeta.softBg,
                        borderColor: riskMeta.border,
                      }}
                    >
                      <DashboardIcon name="alerts" size={14} />
                      {t(`risk.${alert.risk}`, riskMeta.label)}
                    </span>
                    <span className="simple-alert-card__time">
                      {formatRelativeTime(alert.timestampMs)}
                    </span>
                  </div>

                  <h3 className="simple-alert-card__device">{alert.deviceName}</h3>
                  <p className="simple-alert-card__what">{alert.description}</p>
                  <p className="simple-alert-card__todo">
                    <strong>{t('overview.whatToDo')}</strong> {alert.recommendation}
                  </p>

                  <div className="simple-alert-card__actions">
                    <button
                      type="button"
                      className="dash-action-btn dash-action-btn--primary"
                      onClick={() => onSelectDevice(alert.deviceId)}
                    >
                      {t('overview.viewDevice')}
                    </button>
                    {alert.status === 'Open' && onAcknowledgeAlert && (
                      <button
                        type="button"
                        className="dash-action-btn"
                        onClick={() => onAcknowledgeAlert(alert.id)}
                      >
                        {t('overview.acknowledge')}
                      </button>
                    )}
                    <details className="simple-more-details">
                      <summary>{t('overview.moreDetails')}</summary>
                      <div className="simple-more-details__body">
                        <span>Alert ref: {alert.incidentId}</span>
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
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      )}

      {/* Radial Device Network Below Alerts */}
      <DashboardTopology
        devices={devices}
        isBackendMode={isBackendMode}
        selectedDeviceId={selectedDeviceId}
        onSelectDevice={onSelectDevice}
        onAddDeviceClick={() => onSelectSection('devices')}
      />

      {/* Short Recent Activity Section */}
      <section className="dash-card simple-activity-card" aria-labelledby="recent-activity-heading">
        <div className="dash-card__header">
          <div>
            <h2 id="recent-activity-heading" className="dash-card__title">
              {t('overview.recentActivity')}
            </h2>
            <p className="dash-card__sub">{t('overview.latestUpdates')}</p>
          </div>
          <button
            type="button"
            className="dash-action-btn"
            onClick={() => onSelectSection('analytics')}
          >
            {t('overview.viewAnalytics')}
          </button>
        </div>

        {recentActivity.length === 0 ? (
          <p className="dash-empty-text">{t('overview.noUpdates')}</p>
        ) : (
          <ul className="simple-activity-list">
            {recentActivity.map((item) => (
              <li key={item.id} className={`simple-activity-item tone-${item.tone || 'normal'}`}>
                <span className="simple-activity-dot" aria-hidden="true" />
                <div className="simple-activity-text">
                  <strong>{item.deviceName || 'System'}</strong>
                  <span> — {item.title}: {item.detail}</span>
                </div>
                <span className="simple-activity-time">{item.time}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export default DashboardOverview