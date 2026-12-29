import DeviceCard from './DeviceCard.jsx'

function DeviceGrid({
  devices,
  viewMode,
  isBackendMode = false,
  selectedDeviceId,
  onSelectDevice,
  onClearFilters,
  totalCount,
  onAddDevice,
  onEditDevice,
  onRemoveDevice,
  onIsolateDevice,
  onRestoreDevice,
}) {
  if (devices.length === 0) {
    const isTrulyEmpty = totalCount === 0 && onAddDevice
    return (
      <div className="dev-empty">
        <div className="dev-empty__icon" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="32" height="32" fill="none">
            {isTrulyEmpty ? (
              <path d="M16 7V25M7 16H25" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            ) : (
              <>
                <circle cx="14" cy="14" r="9" stroke="currentColor" strokeWidth="1.8" />
                <path d="M21 21L27 27" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </>
            )}
          </svg>
        </div>
        <h3 className="dev-empty__title">
          {isTrulyEmpty ? 'No devices registered yet' : 'No matching devices found'}
        </h3>
        <p className="dev-empty__text">
          {isTrulyEmpty
            ? isBackendMode
              ? 'Your workspace is empty. Register a device to save it to your account.'
              : 'Your workspace is empty. Register a new simulated IoT device to begin monitoring.'
            : 'Try clearing your search query or adjusting the device type and status filters.'}
        </p>
        {isTrulyEmpty ? (
          <button type="button" className="btn-primary" onClick={onAddDevice}>
            + Add Device
          </button>
        ) : (
          <button type="button" className="btn-secondary" onClick={onClearFilters}>
            Clear Filters
          </button>
        )}
      </div>
    )
  }

  return (
    <div
      className={`dev-collection dev-collection--${viewMode}`}
      aria-label={`${isBackendMode ? 'Registered' : 'Simulated'} IoT devices in ${viewMode} view`}
    >
      {devices.map((device) => (
        <DeviceCard
          key={device.id}
          device={device}
          viewMode={viewMode}
          isSelected={device.id === selectedDeviceId}
          onSelect={onSelectDevice}
          onEdit={onEditDevice}
          onRemove={onRemoveDevice}
          onIsolate={onIsolateDevice}
          onRestore={onRestoreDevice}
        />
      ))}
    </div>
  )
}

export default DeviceGrid
