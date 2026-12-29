import { useMemo, useState } from 'react'
import {
  formatRelativeTime,
  INCIDENT_RISK_META,
  INCIDENT_STATUS_META,
  sortAlertsByPriority,
} from '../../data/dashboardData.js'
import SentinelNotification from '../SentinelNotification.jsx'
import { DashboardIcon } from './DashboardIcons.jsx'

function RecentAlertsPanel({
  alerts,
  onAcknowledge,
  onResolve,
  onInspectDevice,
  limit,
  showPreview = false,
}) {
  const [filter, setFilter] = useState('all')

  const filteredAlerts = useMemo(() => {
    const sorted = sortAlertsByPriority(alerts)
    const base =
      filter === 'all'
        ? sorted
        : sorted.filter((a) => a.status.toLowerCase() === filter)
    return limit ? base.slice(0, limit) : base
  }, [alerts, filter, limit])

  const latestActive = useMemo(
    () => sortAlertsByPriority(alerts).find((a) => a.status !== 'Resolved') || null,
    [alerts],
  )

  return (
    <section className="dash-card dash-alerts" aria-labelledby="dash-alerts-heading">
      <div className="dash-card__header">
        <div>
          <h2 id="dash-alerts-heading" className="dash-card__title">
            Alerts
          </h2>
          <p className="dash-card__sub">
            Highest priority items appear first, with plain-English steps.
          </p>
        </div>

        <div className="dash-range-tabs" role="tablist" aria-label="Filter alerts by status">
          {[
            { value: 'all', label: 'All' },
            { value: 'open', label: 'Open' },
            { value: 'resolved', label: 'Resolved' },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={filter === opt.value}
              className={`dash-range-tab ${filter === opt.value ? 'dash-range-tab--active' : ''}`.trim()}
              onClick={() => setFilter(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {showPreview && latestActive && (
        <div className="dash-alerts__preview">
          <SentinelNotification
            sender="SENTINEL"
            time={formatRelativeTime(latestActive.timestampMs)}
            title={INCIDENT_RISK_META[latestActive.risk]?.label || latestActive.title}
            message={`${latestActive.deviceName}: ${latestActive.description}`}
            risk={latestActive.risk}
            visible
          />
        </div>
      )}

      {filteredAlerts.length === 0 ? (
        <p className="dash-empty-text">No alerts to show right now. Everything looks good!</p>
      ) : (
        <ul className="dash-alert-list">
          {filteredAlerts.map((alert) => {
            const riskMeta = INCIDENT_RISK_META[alert.risk] || INCIDENT_RISK_META.Medium
            const statusMeta = INCIDENT_STATUS_META[alert.status] || INCIDENT_STATUS_META.Open

            return (
              <li
                key={alert.id}
                className={`simple-alert-card ${alert.isUnread ? 'dash-alert-item--unread' : ''}`.trim()}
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
                    {riskMeta.label}
                  </span>
                  <span
                    className="dash-mini-badge"
                    style={{
                      color: statusMeta.color,
                      backgroundColor: statusMeta.softBg,
                    }}
                  >
                    {statusMeta.label}
                  </span>
                </div>

                <h3 className="simple-alert-card__device">{alert.deviceName}</h3>
                <p className="simple-alert-card__what">{alert.description}</p>
                <p className="simple-alert-card__todo">
                  <strong>What to do:</strong> {alert.recommendation}
                </p>

                <div className="simple-alert-card__actions">
                  <button
                    type="button"
                    className="dash-action-btn dash-action-btn--primary"
                    onClick={() => onInspectDevice(alert.deviceId)}
                  >
                    View Device
                  </button>
                  {alert.status === 'Open' && (
                    <button
                      type="button"
                      className="dash-action-btn"
                      onClick={() => onAcknowledge(alert.id)}
                    >
                      Acknowledge
                    </button>
                  )}
                  {alert.status !== 'Resolved' && (
                    <button
                      type="button"
                      className="dash-action-btn dash-action-btn--success"
                      onClick={() => onResolve(alert.id)}
                    >
                      Mark Resolved
                    </button>
                  )}
                </div>

                <details className="simple-more-details">
                  <summary>More Details</summary>
                  <div className="simple-more-details__body">
                    <span>Alert ref: {alert.incidentId}</span>
                    <span>Reported: {formatRelativeTime(alert.timestampMs)}</span>
                    <span>Expected: {alert.expectedBehaviour}</span>
                    <span>Observed: {alert.observedBehaviour}</span>
                  </div>
                </details>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export default RecentAlertsPanel