import { useEffect, useState } from 'react'
import { usePreferences } from '../../context/PreferencesContext.jsx'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { INCIDENT_RISK_META } from '../../data/dashboardData.js'

const TOOLTIP_STYLE = {
  backgroundColor: 'rgba(255, 255, 255, 0.96)',
  border: '1px solid rgba(0, 102, 255, 0.18)',
  borderRadius: '12px',
  boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)',
  fontSize: '12px',
  color: '#0F172A',
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (e) => setReduced(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}

/* -------------------------------------------------------------------------- */
/* 1. Large Network Activity Area Chart (selectable legends + fullscreen)     */
/* -------------------------------------------------------------------------- */
export function NetworkActivityChart({
  series,
  isBackendMode = false,
  onSelectSpike,
  hasOpenOverlay = false,
}) {
  const { t } = usePreferences()
  const reduced = useReducedMotion()
  const [showNormal, setShowNormal] = useState(true)
  const [showSuspicious, setShowSuspicious] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    if (!isFullscreen) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => {
      if (e.key === 'Escape' && !hasOpenOverlay) {
        e.preventDefault()
        setIsFullscreen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [isFullscreen, hasOpenOverlay])

  const totalEvents = series.reduce((sum, b) => sum + b.total, 0)

  const handleChartClick = (state) => {
    const idx = state?.activeTooltipIndex
    if (typeof idx === 'number' && series[idx] && series[idx].events.length > 0) {
      onSelectSpike?.(series[idx])
    }
  }

  return (
    <section
      className={`anl-card anl-card--wide ${isFullscreen ? 'anl-card--fullscreen' : ''}`.trim()}
      aria-labelledby="anl-activity-heading"
    >
      <div className="anl-card__head">
        <div>
          <h3 id="anl-activity-heading" className="anl-card__title">
            {t('anl.networkActivity')}
          </h3>
          <p className="anl-card__sub">
            {isBackendMode
              ? 'Actual validated telemetry classified as normal or unusual across the selected window.'
              : 'Compare normal and unusual device activity. Click any spike to see the exact events.'}
          </p>
        </div>

        <div className="anl-card__actions">
          <button
            type="button"
            className={`anl-legend-btn ${showNormal ? 'is-on' : ''}`.trim()}
            onClick={() => setShowNormal((p) => !p)}
            aria-pressed={showNormal}
          >
            <i style={{ background: '#0066FF' }} /> {t('anl.normal')}
          </button>
          <button
            type="button"
            className={`anl-legend-btn ${showSuspicious ? 'is-on' : ''}`.trim()}
            onClick={() => setShowSuspicious((p) => !p)}
            aria-pressed={showSuspicious}
          >
            <i style={{ background: '#EF4444' }} /> {t('anl.suspicious')}
          </button>
          <button
            type="button"
            className="anl-icon-btn"
            onClick={() => setIsFullscreen((p) => !p)}
            aria-pressed={isFullscreen}
          >
            {isFullscreen ? 'Exit Full-Screen' : 'Expand'}
          </button>
        </div>
      </div>

      {totalEvents === 0 ? (
        <div className="anl-empty">
          {isBackendMode ? (
            <>
              <strong>Waiting for device activity</strong>
              <span style={{ display: 'block', marginTop: '0.25rem' }}>
                Analytics will appear once monitoring begins.
              </span>
            </>
          ) : (
            'No recorded events match the current filters and time period.'
          )}
        </div>
      ) : (
        <div className={`anl-chart-box ${isFullscreen ? 'anl-chart-box--full' : 'anl-chart-box--lg'}`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={series}
              margin={{ top: 12, right: 18, left: -12, bottom: 4 }}
              onClick={handleChartClick}
            >
              <defs>
                <linearGradient id="anlNormalGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0066FF" stopOpacity={0.34} />
                  <stop offset="95%" stopColor="#00D4FF" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="anlSuspGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#EF4444" stopOpacity={0.34} />
                  <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="4 4" stroke="rgba(15, 23, 42, 0.08)" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={{ stroke: 'rgba(15, 23, 42, 0.12)' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(val, name) => [val, name === 'normal' ? 'Normal activity' : 'Suspicious activity']}
              />
              {showNormal && (
                <Area
                  type="monotone"
                  dataKey="normal"
                  stroke="#0066FF"
                  strokeWidth={2.4}
                  fill="url(#anlNormalGrad)"
                  isAnimationActive={!reduced}
                  activeDot={{ r: 6, stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              )}
              {showSuspicious && (
                <Area
                  type="monotone"
                  dataKey="suspicious"
                  stroke="#EF4444"
                  strokeWidth={2.3}
                  fill="url(#anlSuspGrad)"
                  isAnimationActive={!reduced}
                  activeDot={{ r: 6, stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/* 2. Threat Distribution Donut Chart                                         */
/* -------------------------------------------------------------------------- */
export function ThreatDistributionChart({
  data,
  totalIncidents,
  isBackendMode = false,
  onSelectSeverity,
}) {
  const { t } = usePreferences()
  const reduced = useReducedMotion()
  const nonZero = data.filter((d) => d.value > 0)

  return (
    <section className="anl-card" aria-labelledby="anl-threat-heading">
      <div className="anl-card__head">
        <div>
          <h3 id="anl-threat-heading" className="anl-card__title">
            {t('anl.threatDist')}
          </h3>
          <p className="anl-card__sub">
            Breakdown of alerts by priority. Click any slice to view matching items.
          </p>
        </div>
      </div>

      {totalIncidents === 0 ? (
        <div className="anl-empty">
          {isBackendMode ? (
            <>
              <strong>Waiting for device activity</strong>
              <span style={{ display: 'block', marginTop: '0.25rem' }}>
                Analytics will appear once monitoring begins.
              </span>
            </>
          ) : (
            'No alerts recorded in this time period.'
          )}
        </div>
      ) : (
        <div className="anl-donut-layout">
          <div className="anl-donut-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={nonZero}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="60%"
                  outerRadius="86%"
                  paddingAngle={3}
                  isAnimationActive={!reduced}
                  onClick={(entry) => onSelectSeverity?.(entry.name)}
                  style={{ cursor: 'pointer' }}
                >
                  {nonZero.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} stroke="rgba(255,255,255,0.9)" strokeWidth={2} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(val, name) => [val, INCIDENT_RISK_META[name]?.label || name]}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="anl-donut-center" aria-hidden="true">
              <strong>{totalIncidents}</strong>
              <span>Alerts</span>
            </div>
          </div>

          <ul className="anl-donut-legend">
            {data.map((item) => (
              <li key={item.name}>
                <button
                  type="button"
                  className="anl-donut-legend__btn"
                  onClick={() => item.value > 0 && onSelectSeverity?.(item.name)}
                  disabled={item.value === 0}
                >
                  <i style={{ background: item.color }} />
                  <span>{t(`risk.${item.name}`, INCIDENT_RISK_META[item.name]?.label || item.name)}</span>
                  <strong>{item.value}</strong>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/* 3. Device Health Analytics (mutually exclusive & separated dimensions)     */
/* -------------------------------------------------------------------------- */
export function DeviceHealthCharts({ breakdown, isBackendMode = false }) {
  const { t } = usePreferences()
  const reduced = useReducedMotion()
  const { total, healthChart, operationalChart, isolation } = breakdown

  return (
    <section className="anl-card" aria-labelledby="anl-health-heading">
      <div className="anl-card__head">
        <div>
          <h3 id="anl-health-heading" className="anl-card__title">
            {t('anl.deviceHealth')}
          </h3>
          <p className="anl-card__sub">
            {isBackendMode
              ? 'Hardware health and operational state from your registered account devices.'
              : 'Health, power state, and paused connections shown separately so no device is counted twice.'}
          </p>
        </div>
      </div>

      {total === 0 ? (
        <div className="anl-empty">No registered devices to display yet.</div>
      ) : (
        <div className="anl-health-grid">
          <div className="anl-health-panel">
            <span className="anl-health-label">Hardware Health (Total = {total})</span>
            <div className="anl-chart-box anl-chart-box--sm">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={healthChart} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10.5, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="value" radius={[7, 7, 0, 0]} isAnimationActive={!reduced}>
                    {healthChart.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="anl-health-panel">
            <span className="anl-health-label">Operational State (Total = {total})</span>
            <div className="anl-chart-box anl-chart-box--sm">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={operationalChart} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10.5, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="value" radius={[7, 7, 0, 0]} isAnimationActive={!reduced}>
                    {operationalChart.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {!isBackendMode && (
            <div className="anl-isolation-strip">
              <div className="anl-isolation-meta">
                <span className="anl-health-label">Connection Status (Independent)</span>
                <span>
                  <strong>{isolation.isolated}</strong> paused · <strong>{isolation.connected}</strong> connected
                </span>
              </div>
              <div className="anl-isolation-bar" role="img" aria-label={`${isolation.isolated} paused, ${isolation.connected} connected`}>
                <span
                  className="anl-isolation-fill"
                  style={{ width: `${total > 0 ? (isolation.isolated / total) * 100 : 0}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/* 4. Most Affected Devices Horizontal Bar Chart                              */
/* -------------------------------------------------------------------------- */
export function MostAffectedDevicesChart({ items, isBackendMode = false, onSelectDevice }) {
  const { t } = usePreferences()
  const reduced = useReducedMotion()

  return (
    <section className="anl-card" aria-labelledby="anl-affected-heading">
      <div className="anl-card__head">
        <div>
          <h3 id="anl-affected-heading" className="anl-card__title">
            {t('anl.mostAffected')}
          </h3>
          <p className="anl-card__sub">
            Devices with the most alerts in this range. Click a bar to inspect history.
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="anl-empty">
          {isBackendMode ? (
            <>
              <strong>Waiting for device activity</strong>
              <span style={{ display: 'block', marginTop: '0.25rem' }}>
                Analytics will appear once monitoring begins.
              </span>
            </>
          ) : (
            'No device alerts recorded for the selected filters.'
          )}
        </div>
      ) : (
        <div className="anl-affected-wrap">
          <div className="anl-chart-box anl-chart-box--md">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={items}
                layout="vertical"
                margin={{ top: 6, right: 20, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(15, 23, 42, 0.08)" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={120}
                  tick={{ fontSize: 11.5, fill: '#0F172A', fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value, _name, props) => [
                    `${value} alert(s) · Highest: ${INCIDENT_RISK_META[props.payload.highestRisk]?.label || props.payload.highestRisk}`,
                    props.payload.code,
                  ]}
                />
                <Bar
                  dataKey="count"
                  radius={[0, 8, 8, 0]}
                  barSize={20}
                  isAnimationActive={!reduced}
                  onClick={(entry) => onSelectDevice?.(entry.deviceId, entry.name)}
                  style={{ cursor: 'pointer' }}
                >
                  {items.map((item) => {
                    const riskMeta = INCIDENT_RISK_META[item.highestRisk] || INCIDENT_RISK_META.Low
                    return <Cell key={item.deviceId || item.code} fill={riskMeta.color} />
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="anl-affected-pills">
            {items.map((item) => {
              const riskMeta = INCIDENT_RISK_META[item.highestRisk] || INCIDENT_RISK_META.Low
              return (
                <button
                  key={item.deviceId || item.code}
                  type="button"
                  className="anl-affected-pill"
                  onClick={() => onSelectDevice?.(item.deviceId, item.name)}
                >
                  <span className="anl-affected-pill__name">{item.name}</span>
                  <span className="anl-affected-pill__code">{item.code}</span>
                  <span
                    className="anl-affected-pill__risk"
                    style={{ color: riskMeta.color, background: riskMeta.softBg }}
                  >
                    {item.count} · {riskMeta.shortLabel || item.highestRisk}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/* 5. Simulated Risk Trend Line Chart                                         */
/* -------------------------------------------------------------------------- */
export function RiskTrendChart({ series, isBackendMode = false }) {
  const { t } = usePreferences()
  const reduced = useReducedMotion()
  const hasData = isBackendMode
    ? series.some((b) => b.incidents > 0)
    : series.some((b) => b.incidents > 0)

  return (
    <section className="anl-card" aria-labelledby="anl-risk-heading">
      <div className="anl-card__head">
        <div>
          <div className="anl-title-with-info">
            <h3 id="anl-risk-heading" className="anl-card__title">
              {isBackendMode ? 'Alert Frequency Over Time' : t('anl.riskTrend')}
            </h3>
            {!isBackendMode && (
              <span
                className="anl-info-tip"
                tabIndex={0}
                aria-label="How simulated risk is calculated"
                title="Rule-based demo score per period: Information = 10, Needs attention = 25, High priority = 50, Immediate action = 80 (capped at 100)."
              >
                i
              </span>
            )}
          </div>
          <p className="anl-card__sub">
            {isBackendMode
              ? 'Count of backend-generated security alerts per time bucket (no fabricated risk score).'
              : 'Simple demo risk score over time based on alert priority (max 100).'}
          </p>
        </div>
        {!isBackendMode && <span className="anl-sim-badge">Simulated</span>}
      </div>

      {!hasData ? (
        <div className="anl-empty">
          {isBackendMode ? (
            <>
              <strong>No alerts recorded in this time window.</strong>
              <span style={{ display: 'block', marginTop: '0.25rem' }}>
                Alert frequency updates automatically as monitoring receives data.
              </span>
            </>
          ) : (
            'No alerts recorded in this range — simulated risk is 0.'
          )}
        </div>
      ) : (
        <div className="anl-chart-box anl-chart-box--md">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 12, right: 18, left: -16, bottom: 4 }}>
              <CartesianGrid strokeDasharray="4 4" stroke="rgba(15, 23, 42, 0.08)" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={{ stroke: 'rgba(15, 23, 42, 0.12)' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={!isBackendMode}
                domain={isBackendMode ? [0, 'auto'] : [0, 100]}
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(val, _name, props) =>
                  isBackendMode
                    ? [`${val} alert(s)`, 'Alerts Recorded']
                    : [
                        `${val} / 100 (${props.payload.incidents} alert(s))`,
                        'Simulated Risk',
                      ]
                }
              />
              <Line
                type="monotone"
                dataKey={isBackendMode ? 'incidents' : 'score'}
                stroke="#8B5CF6"
                strokeWidth={2.6}
                dot={{ r: 4, fill: '#8B5CF6', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                activeDot={{ r: 6, fill: '#0066FF', stroke: '#FFFFFF', strokeWidth: 2 }}
                isAnimationActive={!reduced}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}