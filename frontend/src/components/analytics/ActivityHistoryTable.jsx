import { useMemo, useState } from 'react'
import { EVENT_CATEGORY_META } from '../../data/analyticsHelpers.js'
import {
  formatFullTimestamp,
  INCIDENT_RISK_META,
  INCIDENT_STATUS_META,
} from '../../data/dashboardData.js'

const PAGE_SIZE_OPTIONS = [10, 25]

const RISK_SORT_RANK = { Low: 1, Medium: 2, High: 3, Critical: 4 }

function ActivityHistoryTable({ events, isBackendMode = false, onSelectEvent }) {
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState('timestamp')
  const [sortDir, setSortDir] = useState('desc')
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(1)

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = q
      ? events.filter((e) =>
          `${e.deviceName} ${e.deviceCode} ${e.category} ${e.description} ${e.label} ${
            e.risk || ''
          } ${e.incidentStatus || ''}`
            .toLowerCase()
            .includes(q),
        )
      : events

    const sorted = [...list].sort((a, b) => {
      let cmp = 0
      if (sortBy === 'device') {
        cmp = String(a.deviceName || '').localeCompare(String(b.deviceName || ''))
      } else if (sortBy === 'category') {
        cmp = String(a.category || '').localeCompare(String(b.category || ''))
      } else if (sortBy === 'risk') {
        cmp = (RISK_SORT_RANK[a.risk] || 0) - (RISK_SORT_RANK[b.risk] || 0)
      } else {
        cmp = a.timestampMs - b.timestampMs
      }
      return sortDir === 'asc' ? cmp : -cmp
    })

    return sorted
  }, [events, search, sortBy, sortDir])

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize))
  const safePage = Math.min(page, totalPages)

  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filteredAndSorted.slice(start, start + pageSize)
  }, [filteredAndSorted, safePage, pageSize])

  const toggleSort = (field) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortBy(field)
      setSortDir('desc')
    }
    setPage(1)
  }

  const arrow = (field) => (sortBy === field ? (sortDir === 'desc' ? ' ↓' : ' ↑') : '')

  return (
    <section className="anl-card anl-card--wide" aria-labelledby="anl-history-heading">
      <div className="anl-card__head">
        <div>
          <h3 id="anl-history-heading" className="anl-card__title">
            Activity History
          </h3>
          <p className="anl-card__sub">
            {filteredAndSorted.length} matching record(s) · Click any row for full details
          </p>
        </div>

        <div className="anl-history-controls">
          <input
            type="search"
            className="anl-search-input"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search events..."
            aria-label="Search activity history"
          />
          <select
            className="anl-select"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value))
              setPage(1)
            }}
            aria-label="Rows per page"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </select>
        </div>
      </div>

      {pageRows.length === 0 ? (
        <div className="anl-empty">
          {isBackendMode ? (
            <>
              <strong>Waiting for device activity</strong>
              <span style={{ display: 'block', marginTop: '0.25rem' }}>
                Analytics will appear once monitoring begins.
              </span>
            </>
          ) : (
            'No activity history records match your filters or search query.'
          )}
        </div>
      ) : (
        <>
          <div className="anl-table-wrap">
            <table className="anl-table">
              <thead>
                <tr>
                  <th>
                    <button type="button" className="anl-sort-btn" onClick={() => toggleSort('timestamp')}>
                      Timestamp{arrow('timestamp')}
                    </button>
                  </th>
                  <th>
                    <button type="button" className="anl-sort-btn" onClick={() => toggleSort('device')}>
                      Device{arrow('device')}
                    </button>
                  </th>
                  <th>
                    <button type="button" className="anl-sort-btn" onClick={() => toggleSort('category')}>
                      Category{arrow('category')}
                    </button>
                  </th>
                  <th>Description</th>
                  <th>
                    <button type="button" className="anl-sort-btn" onClick={() => toggleSort('risk')}>
                      Risk{arrow('risk')}
                    </button>
                  </th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((evt) => {
                  const cat = EVENT_CATEGORY_META[evt.category] || EVENT_CATEGORY_META.telemetry
                  const riskMeta = evt.risk ? INCIDENT_RISK_META[evt.risk] : null
                  const statusMeta = evt.incidentStatus
                    ? INCIDENT_STATUS_META[evt.incidentStatus]
                    : null

                  return (
                    <tr
                      key={evt.id}
                      className="anl-table__row"
                      tabIndex={0}
                      onClick={() => onSelectEvent?.(evt)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onSelectEvent?.(evt)
                        }
                      }}
                    >
                      <td className="anl-cell-time">{formatFullTimestamp(evt.timestampMs)}</td>
                      <td>
                        <div className="anl-cell-device">
                          <strong>{evt.deviceName}</strong>
                          <span>{evt.deviceCode}</span>
                        </div>
                      </td>
                      <td>
                        <span
                          className="anl-cat-badge"
                          style={{ color: cat.color, background: cat.bg }}
                        >
                          {cat.label}
                        </span>
                      </td>
                      <td className="anl-cell-desc">
                        {evt.description}
                        {evt.isSample && <span className="anl-sample-pill">Sample</span>}
                      </td>
                      <td>
                        {riskMeta ? (
                          <span
                            className="anl-risk-badge"
                            style={{
                              color: riskMeta.color,
                              background: riskMeta.softBg,
                              borderColor: riskMeta.border,
                            }}
                          >
                            {riskMeta.label}
                          </span>
                        ) : (
                          <span className="anl-muted">—</span>
                        )}
                      </td>
                      <td>
                        {statusMeta ? (
                          <span
                            className="anl-status-badge"
                            style={{
                              color: statusMeta.color,
                              background: statusMeta.softBg,
                              borderColor: statusMeta.border,
                            }}
                          >
                            {statusMeta.label}
                          </span>
                        ) : (
                          <span className="anl-muted">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="anl-pagination">
            <span className="anl-pagination__info">
              Page {safePage} of {totalPages} ({filteredAndSorted.length} records)
            </span>
            <div className="anl-pagination__btns">
              <button
                type="button"
                className="anl-icon-btn"
                onClick={() => setPage(Math.max(1, safePage - 1))}
                disabled={safePage <= 1}
              >
                ← Prev
              </button>
              <button
                type="button"
                className="anl-icon-btn"
                onClick={() => setPage(Math.min(totalPages, safePage + 1))}
                disabled={safePage >= totalPages}
              >
                Next →
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  )
}

export default ActivityHistoryTable