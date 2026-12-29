import { useCallback, useMemo, useState } from 'react'
import { DEVICE_TYPE_OPTIONS, STATUS_FILTER_OPTIONS } from '../../data/simulatedDevices.js'
import DeviceGrid from '../devices/DeviceGrid.jsx'
import ConfirmRemoveModal from './ConfirmRemoveModal.jsx'
import DeviceFormModal from './DeviceFormModal.jsx'

const SORT_OPTIONS = [
  { value: 'name-asc', label: 'Name (A → Z)' },
  { value: 'name-desc', label: 'Name (Z → A)' },
  { value: 'risk-desc', label: 'Security Risk (High → Low)' },
  { value: 'status', label: 'Operational Status' },
  { value: 'interval-asc', label: 'Reporting Interval' },
]

const RISK_RANK = { high: 3, medium: 2, low: 1 }
const STATUS_RANK = { online: 1, starting: 2, restarting: 3, shutting_down: 4, offline: 5 }

function DeviceManagementView({
  devices,
  summary,
  isBackendMode = false,
  selectedDeviceId,
  onSelectDevice,
  onAddDevice,
  onEditDevice,
  onRemoveDevice,
  onIsolateDevice,
  onRestoreDevice,
  onResetWorkspace,
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('all')
  const [sortBy, setSortBy] = useState('name-asc')
  const [viewMode, setViewMode] = useState('grid')

  const [formModal, setFormModal] = useState(null) // { mode: 'add' | 'edit', device? }
  const [removeTarget, setRemoveTarget] = useState(null)

  const summaryCards = isBackendMode
    ? [
        { id: 'all', label: 'Registered Devices', value: summary.total, color: '#0066FF' },
        { id: 'online', label: 'Online Devices', value: summary.online, color: '#10B981' },
        { id: 'offline', label: 'Offline Devices', value: summary.offline, color: '#64748B' },
        { id: 'warnings', label: 'Warning Devices', value: summary.warnings, color: '#F59E0B' },
      ]
    : [
        { id: 'all', label: 'Registered Devices', value: summary.total, color: '#0066FF' },
        { id: 'online', label: 'Online Devices', value: summary.online, color: '#10B981' },
        { id: 'offline', label: 'Offline Devices', value: summary.offline, color: '#64748B' },
        { id: 'warnings', label: 'Warning Devices', value: summary.warnings, color: '#F59E0B' },
        { id: 'isolated', label: 'Isolated Devices', value: summary.isolated, color: '#8B5CF6' },
      ]

  const filteredAndSorted = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()

    const filtered = devices.filter((device) => {
      if (query) {
        const matchName = device.name.toLowerCase().includes(query)
        const matchCode = device.code.toLowerCase().includes(query)
        const matchZone = device.zone.toLowerCase().includes(query)
        if (!matchName && !matchCode && !matchZone) return false
      }

      if (typeFilter !== 'All' && device.type !== typeFilter) return false

      if (statusFilter === 'online' && (device.isolated || device.operationalStatus !== 'online')) {
        return false
      }
      if (statusFilter === 'offline' && (device.isolated || device.operationalStatus !== 'offline')) {
        return false
      }
      if (
        statusFilter === 'warnings' &&
        device.health === 'healthy' &&
        device.securityRisk === 'low'
      ) {
        return false
      }
      if (statusFilter === 'isolated' && !device.isolated) {
        return false
      }
      if (
        statusFilter === 'transitioning' &&
        !['starting', 'shutting_down', 'restarting'].includes(device.operationalStatus)
      ) {
        return false
      }
      return true
    })

    return [...filtered].sort((a, b) => {
      if (sortBy === 'name-desc') return b.name.localeCompare(a.name)
      if (sortBy === 'risk-desc') {
        return (RISK_RANK[b.securityRisk] || 0) - (RISK_RANK[a.securityRisk] || 0)
      }
      if (sortBy === 'status') {
        return (
          (STATUS_RANK[a.operationalStatus] || 9) - (STATUS_RANK[b.operationalStatus] || 9)
        )
      }
      if (sortBy === 'interval-asc') {
        return (a.reportingInterval || 30) - (b.reportingInterval || 30)
      }
      return a.name.localeCompare(b.name)
    })
  }, [devices, searchQuery, typeFilter, statusFilter, sortBy])

  const hasActiveFilters =
    searchQuery.trim() !== '' || typeFilter !== 'All' || statusFilter !== 'all'

  const handleClearFilters = useCallback(() => {
    setSearchQuery('')
    setTypeFilter('All')
    setStatusFilter('all')
  }, [])

  const handleFormSubmit = useCallback(
    (payload) => {
      if (formModal?.mode === 'edit' && formModal.device) {
        return onEditDevice(formModal.device.id, payload)
      }
      return onAddDevice(payload)
    },
    [formModal, onAddDevice, onEditDevice],
  )

  return (
    <div className="dash-module-stack">
      {/* Management Top Action Header */}
      <div className="dash-mgmt-head">
        <div>
          <h2 className="dash-card__title">
            {isBackendMode ? 'Device Registry' : 'Simulated Device Registry'}
          </h2>
          <p className="dash-card__sub">
            {isBackendMode
              ? 'Register, edit, or remove devices saved to your account.'
              : 'Register, edit, isolate, test, or remove endpoints stored privately for your demo profile.'}
          </p>
        </div>

        <button
          type="button"
          className="btn-primary dash-add-btn"
          onClick={() => setFormModal({ mode: 'add' })}
        >
          + Add Device
        </button>
      </div>

      {/* Summary Cards */}
      <section
        className={`dash-kpi-grid ${isBackendMode ? '' : 'dash-kpi-grid--5'}`.trim()}
        aria-label="Device overview counts"
      >
        {summaryCards.map((card) => {
          const isActive = statusFilter === card.id
          return (
            <button
              key={card.id}
              type="button"
              className={`dash-kpi-card ${isActive ? 'dash-kpi-card--active' : ''}`.trim()}
              style={{ '--kpi-color': card.color }}
              onClick={() =>
                setStatusFilter(card.id === statusFilter && card.id !== 'all' ? 'all' : card.id)
              }
              aria-pressed={isActive}
            >
              <span className="dash-kpi-card__label">{card.label}</span>
              <strong key={`${card.id}-${card.value}`} className="dash-kpi-card__value">
                {card.value}
              </strong>
            </button>
          )
        })}
      </section>

      {/* Search, Type, Status, Sort, Grid/List, Reset */}
      <section className="dev-filters" aria-label="Search, filter, and sort devices">
        <div className="dev-filters__main">
          <label className="dev-search">
            <svg viewBox="0 0 18 18" width="16" height="16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.6" />
              <path
                d="M12.2 12.2L15.5 15.5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
            <input
              type="search"
              className="dev-search__input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, ID, or location..."
              aria-label="Search registered devices"
            />
          </label>

          <label className="dev-select-wrap">
            <span className="dev-select-wrap__label">Type</span>
            <select
              className="dev-select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              {DEVICE_TYPE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>

          <label className="dev-select-wrap">
            <span className="dev-select-wrap__label">Status</span>
            <select
              className="dev-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              {(isBackendMode
                ? STATUS_FILTER_OPTIONS.filter(
                    (opt) => opt.value !== 'isolated' && opt.value !== 'transitioning',
                  )
                : STATUS_FILTER_OPTIONS
              ).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="dev-select-wrap">
            <span className="dev-select-wrap__label">Sort</span>
            <select
              className="dev-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="dev-filters__actions">
          <div className="dev-view-toggle" role="group" aria-label="Layout view">
            <button
              type="button"
              className={`dev-view-btn ${viewMode === 'grid' ? 'dev-view-btn--active' : ''}`.trim()}
              onClick={() => setViewMode('grid')}
              aria-pressed={viewMode === 'grid'}
            >
              Grid
            </button>
            <button
              type="button"
              className={`dev-view-btn ${viewMode === 'list' ? 'dev-view-btn--active' : ''}`.trim()}
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
            >
              List
            </button>
          </div>

          <button
            type="button"
            className="dev-action-btn"
            onClick={handleClearFilters}
            disabled={!hasActiveFilters}
          >
            Clear
          </button>

          {!isBackendMode && onResetWorkspace && (
            <button
              type="button"
              className="dev-action-btn dev-action-btn--reset"
              onClick={() => {
                onResetWorkspace()
                handleClearFilters()
              }}
            >
              Reset Defaults
            </button>
          )}
        </div>
      </section>

      {/* Managed Device Grid / List */}
      <DeviceGrid
        devices={filteredAndSorted}
        viewMode={viewMode}
        isBackendMode={isBackendMode}
        selectedDeviceId={selectedDeviceId}
        totalCount={devices.length}
        onSelectDevice={onSelectDevice}
        onClearFilters={handleClearFilters}
        onAddDevice={() => setFormModal({ mode: 'add' })}
        onEditDevice={(device) => setFormModal({ mode: 'edit', device })}
        onRemoveDevice={(device) => setRemoveTarget(device)}
        onIsolateDevice={onIsolateDevice}
        onRestoreDevice={onRestoreDevice}
      />

      {/* Add / Edit Modal */}
      {formModal && (
        <DeviceFormModal
          mode={formModal.mode}
          device={formModal.device}
          existingDevices={devices}
          isBackendMode={isBackendMode}
          onSubmit={handleFormSubmit}
          onClose={() => setFormModal(null)}
        />
      )}

      {/* Remove Confirmation Modal */}
      <ConfirmRemoveModal
        device={removeTarget}
        isBackendMode={isBackendMode}
        onConfirm={onRemoveDevice}
        onClose={() => setRemoveTarget(null)}
      />
    </div>
  )
}

export default DeviceManagementView
