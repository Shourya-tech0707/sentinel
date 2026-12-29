import { DEVICE_TYPE_OPTIONS, STATUS_FILTER_OPTIONS } from '../../data/simulatedDevices.js'

function DeviceFilters({
  searchQuery,
  typeFilter,
  statusFilter,
  viewMode,
  hasActiveFilters,
  onSearchChange,
  onTypeChange,
  onStatusChange,
  onViewModeChange,
  onClearFilters,
  onResetSimulation,
}) {
  return (
    <section className="dev-filters" aria-label="Search and filter devices">
      <div className="dev-filters__main">
        {/* Search by name or ID */}
        <label className="dev-search">
          <svg viewBox="0 0 18 18" width="16" height="16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.6" />
            <path d="M12.2 12.2L15.5 15.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            className="dev-search__input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search by device name or ID..."
            aria-label="Search devices by name or ID"
          />
        </label>

        {/* Device type dropdown */}
        <label className="dev-select-wrap">
          <span className="dev-select-wrap__label">Type</span>
          <select
            className="dev-select"
            value={typeFilter}
            onChange={(e) => onTypeChange(e.target.value)}
            aria-label="Filter by device type"
          >
            {DEVICE_TYPE_OPTIONS.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>

        {/* Operational status dropdown */}
        <label className="dev-select-wrap">
          <span className="dev-select-wrap__label">Status</span>
          <select
            className="dev-select"
            value={statusFilter}
            onChange={(e) => onStatusChange(e.target.value)}
            aria-label="Filter by operational status"
          >
            {STATUS_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="dev-filters__actions">
        {/* Grid / List View Switch */}
        <div className="dev-view-toggle" role="group" aria-label="Layout view">
          <button
            type="button"
            className={`dev-view-btn ${viewMode === 'grid' ? 'dev-view-btn--active' : ''}`.trim()}
            onClick={() => onViewModeChange('grid')}
            aria-pressed={viewMode === 'grid'}
            aria-label="Grid view"
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
              <rect x="9" y="2" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
              <rect x="2" y="9" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
              <rect x="9" y="9" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
            </svg>
            <span>Grid</span>
          </button>

          <button
            type="button"
            className={`dev-view-btn ${viewMode === 'list' ? 'dev-view-btn--active' : ''}`.trim()}
            onClick={() => onViewModeChange('list')}
            aria-pressed={viewMode === 'list'}
            aria-label="List view"
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
              <path d="M2.5 4H13.5M2.5 8H13.5M2.5 12H13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span>List</span>
          </button>
        </div>

        <button
          type="button"
          className="dev-action-btn"
          onClick={onClearFilters}
          disabled={!hasActiveFilters}
        >
          Clear Filters
        </button>

        <button
          type="button"
          className="dev-action-btn dev-action-btn--reset"
          onClick={onResetSimulation}
        >
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true">
            <path d="M2.8 8A5.2 5.2 0 1 1 4.4 11.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M2.8 4.8V8H6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Reset Simulation</span>
        </button>
      </div>
    </section>
  )
}

export default DeviceFilters
