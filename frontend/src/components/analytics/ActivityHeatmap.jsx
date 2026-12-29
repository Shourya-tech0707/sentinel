import { useState } from 'react'
import { usePreferences } from '../../context/PreferencesContext.jsx'

function getCellClass(cell, maxCount) {
  if (!cell.hasData) return 'hm-cell hm-cell--nodata'
  if (cell.total === 0) return 'hm-cell hm-cell--zero'
  const ratio = maxCount > 0 ? cell.total / maxCount : 0
  if (ratio >= 0.75) return 'hm-cell hm-cell--l4'
  if (ratio >= 0.5) return 'hm-cell hm-cell--l3'
  if (ratio >= 0.25) return 'hm-cell hm-cell--l2'
  return 'hm-cell hm-cell--l1'
}

const HOUR_TICKS = [0, 3, 6, 9, 12, 15, 18, 21]

function ActivityHeatmap({ heatmap, isBackendMode = false }) {
  const { t } = usePreferences()
  const { rows, maxCount, hasAnyData } = heatmap
  const [focusedCell, setFocusedCell] = useState(null)

  return (
    <section className="anl-card anl-card--wide" aria-labelledby="anl-heatmap-heading">
      <div className="anl-card__head">
        <div>
          <h3 id="anl-heatmap-heading" className="anl-card__title">
            {t('anl.heatmap')}
          </h3>
          <p className="anl-card__sub">
            Darker blue means more device activity. Hover or focus any square for exact counts.
          </p>
        </div>

        <div className="hm-legend" aria-hidden="true">
          <span className="hm-legend__item">
            <i className="hm-cell hm-cell--nodata" /> No data
          </span>
          <span className="hm-legend__item">
            <i className="hm-cell hm-cell--zero" /> 0
          </span>
          <span className="hm-legend__item">
            <i className="hm-cell hm-cell--l1" /> Low
          </span>
          <span className="hm-legend__item">
            <i className="hm-cell hm-cell--l2" />
          </span>
          <span className="hm-legend__item">
            <i className="hm-cell hm-cell--l3" />
          </span>
          <span className="hm-legend__item">
            <i className="hm-cell hm-cell--l4" /> High
          </span>
        </div>
      </div>

      {!hasAnyData ? (
        <div className="anl-empty">
          {isBackendMode ? (
            <>
              <strong>Waiting for device activity</strong>
              <span style={{ display: 'block', marginTop: '0.25rem' }}>
                Analytics will appear once monitoring begins.
              </span>
            </>
          ) : (
            'No recorded events available yet. Try Demo Controls inside a device or load sample history.'
          )}
        </div>
      ) : (
        <div className="hm-scroll">
          <div className="hm-grid" role="grid" aria-label="Network activity heatmap by day and hour">
            <div className="hm-hours" aria-hidden="true">
              <span />
              {Array.from({ length: 24 }, (_, hour) => (
                <span key={hour} className="hm-hour-label">
                  {HOUR_TICKS.includes(hour) ? `${hour.toString().padStart(2, '0')}h` : ''}
                </span>
              ))}
            </div>

            {rows.map((row) => (
              <div key={row.dayLabel} className="hm-row" role="row">
                <span className="hm-day-label" role="rowheader">
                  {row.dayLabel}
                </span>
                {row.cells.map((cell) => {
                  const hourLabel = `${cell.hour.toString().padStart(2, '0')}:00`
                  const desc = !cell.hasData
                    ? `${cell.dayLabel} ${hourLabel} — No recorded data`
                    : cell.total === 0
                      ? `${cell.dayLabel} ${hourLabel} — 0 events (zero activity)`
                      : `${cell.dayLabel} ${hourLabel} — ${cell.total} events (${cell.normal} normal, ${cell.suspicious} suspicious)`

                  return (
                    <button
                      key={`${row.dayIdx}-${cell.hour}`}
                      type="button"
                      role="gridcell"
                      className={getCellClass(cell, maxCount)}
                      aria-label={desc}
                      onMouseEnter={() => setFocusedCell(cell)}
                      onFocus={() => setFocusedCell(cell)}
                      onMouseLeave={() => setFocusedCell(null)}
                      onBlur={() => setFocusedCell(null)}
                    />
                  )
                })}
              </div>
            ))}
          </div>

          <div className="hm-readout" aria-live="polite">
            {focusedCell ? (
              !focusedCell.hasData ? (
                <>
                  <strong>
                    {focusedCell.dayLabel}{' '}
                    {focusedCell.hour.toString().padStart(2, '0')}:00
                  </strong>{' '}
                  — No recorded data exists for this slot.
                </>
              ) : focusedCell.total === 0 ? (
                <>
                  <strong>
                    {focusedCell.dayLabel}{' '}
                    {focusedCell.hour.toString().padStart(2, '0')}:00
                  </strong>{' '}
                  — Zero activity recorded within coverage window.
                </>
              ) : (
                <>
                  <strong>
                    {focusedCell.dayLabel}{' '}
                    {focusedCell.hour.toString().padStart(2, '0')}:00
                  </strong>{' '}
                  — <strong>{focusedCell.total}</strong> events ({focusedCell.normal} normal,{' '}
                  {focusedCell.suspicious} suspicious)
                </>
              )
            ) : (
              'Hover or tab across squares to inspect exact day and hour event counts.'
            )}
          </div>
        </div>
      )}
    </section>
  )
}

export default ActivityHeatmap