import { useCallback, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import DeviceDetails from '../components/devices/DeviceDetails.jsx'
import DeviceFilters from '../components/devices/DeviceFilters.jsx'
import DeviceGrid from '../components/devices/DeviceGrid.jsx'
import DeviceOverview from '../components/devices/DeviceOverview.jsx'
import Footer from '../components/Footer.jsx'
import SentinelNotification from '../components/SentinelNotification.jsx'
import { useDeviceSimulation } from '../hooks/useDeviceSimulation.js'
import '../styles/devices.css'

function DevicesPage({ onReplay, profile, onSignOut }) {
  const {
    devices,
    summary,
    eventLog,
    notification,
    dismissNotification,
    startDevice,
    shutdownDevice,
    restartDevice,
    simulateFault,
    simulateAbnormalActivity,
    simulateUnauthorizedAccess,
    restoreDevice,
    resetSimulation,
  } = useDeviceSimulation()

  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('all')
  const [viewMode, setViewMode] = useState('grid')
  const [selectedDeviceId, setSelectedDeviceId] = useState(null)

  const selectedDevice = useMemo(
    () => devices.find((d) => d.id === selectedDeviceId) || null,
    [devices, selectedDeviceId],
  )

  const filteredDevices = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()

    return devices.filter((device) => {
      if (query) {
        const matchesName = device.name.toLowerCase().includes(query)
        const matchesCode = device.code.toLowerCase().includes(query)
        if (!matchesName && !matchesCode) return false
      }

      if (typeFilter !== 'All' && device.type !== typeFilter) {
        return false
      }

      if (statusFilter === 'online' && device.operationalStatus !== 'online') {
        return false
      }
      if (statusFilter === 'offline' && device.operationalStatus !== 'offline') {
        return false
      }
      if (
        statusFilter === 'warnings' &&
        device.health === 'healthy' &&
        device.securityRisk === 'low'
      ) {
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
  }, [devices, searchQuery, typeFilter, statusFilter])

  const hasActiveFilters =
    searchQuery.trim() !== '' || typeFilter !== 'All' || statusFilter !== 'all'

  const handleClearFilters = useCallback(() => {
    setSearchQuery('')
    setTypeFilter('All')
    setStatusFilter('all')
  }, [])

  const handleResetSimulation = useCallback(() => {
    resetSimulation()
    handleClearFilters()
  }, [resetSimulation, handleClearFilters])

  const actions = useMemo(
    () => ({
      startDevice,
      shutdownDevice,
      restartDevice,
      simulateFault,
      simulateAbnormalActivity,
      simulateUnauthorizedAccess,
      restoreDevice,
    }),
    [
      startDevice,
      shutdownDevice,
      restartDevice,
      simulateFault,
      simulateAbnormalActivity,
      simulateUnauthorizedAccess,
      restoreDevice,
    ],
  )

  return (
    <div className="site-page devices-page">
      <main className="site-main">
        {profile ? (
          <section className="demo-welcome">
            <div>
              <p>Simulated network</p>
              <h1>Welcome, {profile.name}</h1>
              <span>{profile.email}</span>
            </div>
            <button type="button" onClick={onSignOut}>Sign out</button>
          </section>
        ) : (
          <section className="dev-hero" aria-labelledby="devices-hero-heading">
            <div className="dev-hero__badge">
              <span className="dev-hero__badge-dot" aria-hidden="true" />
              <span>Interactive Simulation</span>
            </div>
            <h1 id="devices-hero-heading" className="dev-hero__title">
              Every Device. Connected.
              <br />
              <span className="dev-hero__accent">Every Signal. Monitored.</span>
            </h1>
            <p className="dev-hero__desc">
              Explore how SENTINEL monitors connected devices and identifies suspicious
              behaviour. All telemetry, status changes, and alerts below are simulated.
            </p>
          </section>
        )}

        {/* Interactive Network Overview Summary Cards */}
        <DeviceOverview
          summary={summary}
          activeStatusFilter={statusFilter}
          onSelectFilter={setStatusFilter}
        />

        {/* Search, Filtering, View Switch, Reset */}
        <DeviceFilters
          searchQuery={searchQuery}
          typeFilter={typeFilter}
          statusFilter={statusFilter}
          viewMode={viewMode}
          hasActiveFilters={hasActiveFilters}
          onSearchChange={setSearchQuery}
          onTypeChange={setTypeFilter}
          onStatusChange={setStatusFilter}
          onViewModeChange={setViewMode}
          onClearFilters={handleClearFilters}
          onResetSimulation={handleResetSimulation}
        />

        {/* Device Collection (Grid / List / Empty State) */}
        <DeviceGrid
          devices={filteredDevices}
          viewMode={viewMode}
          selectedDeviceId={selectedDeviceId}
          onSelectDevice={setSelectedDeviceId}
          onClearFilters={handleClearFilters}
        />

        {/* Simulated Event History Log */}
        <section className="dev-history" aria-labelledby="dev-history-heading">
          <div className="dev-history__header">
            <div>
              <h2 id="dev-history-heading" className="dev-history__title">
                Simulated Event History
              </h2>
              <p className="dev-history__sub">
                Live frontend log updated as you trigger lifecycle, fault, or security simulations.
              </p>
            </div>
            <span className="dev-history__count">{eventLog.length} events</span>
          </div>

          <ul className="dev-history__list">
            {eventLog.map((entry) => (
              <li
                key={entry.id}
                className={`dev-history__item dev-history__item--${entry.tone}`}
              >
                <div className="dev-history__item-main">
                  <span className="dev-history__dot" aria-hidden="true" />
                  <div>
                    <div className="dev-history__item-title">
                      <strong>{entry.deviceName}</strong> — {entry.title}
                    </div>
                    <p className="dev-history__item-detail">{entry.detail}</p>
                  </div>
                </div>
                <span className="dev-history__item-time">{entry.time}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>

      {/* Responsive Glassmorphism Device Details Drawer */}
      <DeviceDetails
        device={selectedDevice}
        actions={actions}
        onClose={() => setSelectedDeviceId(null)}
      />

      {/* Smartphone-style In-Page Security Notification Toast (portaled above navbar & drawer) */}
      {notification &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="dev-notif-toast">
            <SentinelNotification
              key={notification.id}
              sender={notification.sender}
              time={notification.time}
              title={notification.title}
              message={notification.message}
              risk={notification.risk}
              visible
            />
            <button
              type="button"
              className="dev-notif-toast__close"
              onClick={dismissNotification}
              aria-label="Dismiss simulated notification"
            >
              Dismiss
            </button>
          </div>,
          document.body,
        )}

      <Footer onReplay={onReplay} />
    </div>
  )
}

export default DevicesPage
