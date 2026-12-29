import { useState } from 'react'
import { usePreferences } from '../../context/PreferencesContext.jsx'

function DeviceControls({ device, actions }) {
  const { prefs, t } = usePreferences()
  const [demoOpen, setDemoOpen] = useState(false)

  // Remote lifecycle commands & simulations are not available yet for registered accounts
  if (device.isBackendDevice || !actions) {
    return (
      <div className="dev-controls">
        <div className="dev-controls__header">
          <span className="dev-controls__title">{t('controls.title')}</span>
          <span className="dev-controls__isolated-note">Awaiting telemetry</span>
        </div>
        <p className="dev-controls__note">
          Remote power controls, isolation, and live anomaly monitoring will activate once MQTT
          device connectivity is added in a future milestone. You can edit or remove this device
          from <strong>My Devices</strong>.
        </p>
      </div>
    )
  }

  const op = device.operationalStatus
  const isTransitioning =
    op === 'starting' || op === 'shutting_down' || op === 'restarting'
  const isIsolated = Boolean(device.isolated)
  const isOnline = op === 'online'
  const isOffline = op === 'offline'
  const needsRestore =
    isIsolated || isOffline || device.health !== 'healthy' || device.securityRisk !== 'low'

  return (
    <div className="dev-controls">
      <div className="dev-controls__header">
        <span className="dev-controls__title">{t('controls.title')}</span>
        {isTransitioning && (
          <span className="dev-controls__busy">Updating device...</span>
        )}
        {isIsolated && !isTransitioning && (
          <span className="dev-controls__isolated-note">{t('device.isolated')}</span>
        )}
      </div>

      {isIsolated && (
        <p className="dev-controls__banner">
          Communication is paused for safety. Tap <strong>{t('controls.restore')}</strong> to
          reconnect this device.
        </p>
      )}

      {/* Simple Everyday Controls */}
      <div className="dev-controls__group">
        <span className="dev-controls__group-label">{t('controls.power')}</span>
        <div className="dev-controls__row">
          <button
            type="button"
            className="dev-ctrl-btn dev-ctrl-btn--primary"
            disabled={isIsolated || !isOffline || isTransitioning}
            onClick={() => actions.startDevice(device.id)}
          >
            {t('controls.turnOn')}
          </button>

          <button
            type="button"
            className="dev-ctrl-btn"
            disabled={isIsolated || !isOnline || isTransitioning}
            onClick={() => actions.shutdownDevice(device.id)}
          >
            {t('controls.turnOff')}
          </button>

          <button
            type="button"
            className="dev-ctrl-btn"
            disabled={isIsolated || !isOnline || isTransitioning}
            onClick={() => actions.restartDevice(device.id)}
          >
            {t('controls.restart')}
          </button>

          {actions.isolateDevice && (
            <button
              type="button"
              className="dev-ctrl-btn dev-ctrl-btn--isolate"
              disabled={isIsolated || isTransitioning}
              onClick={() => actions.isolateDevice(device.id)}
            >
              {t('controls.pause')}
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        className="dev-ctrl-btn dev-ctrl-btn--restore"
        disabled={!needsRestore || isTransitioning}
        onClick={() => actions.restoreDevice(device.id)}
      >
        {t('controls.restore')}
      </button>

      {/* Collapsible Demo Controls — Hidden unless enabled in Settings → Demo Preferences */}
      {prefs.showDemoControls && (
        <div className="dev-demo-collapse">
          <button
            type="button"
            className="dev-demo-collapse__toggle"
            onClick={() => setDemoOpen((prev) => !prev)}
            aria-expanded={demoOpen}
          >
            <span>{t('controls.demoTitle')}</span>
            <span aria-hidden="true">
              {demoOpen ? `${t('controls.hide')} ▴` : `${t('controls.show')} ▾`}
            </span>
          </button>

          {demoOpen && (
            <div className="dev-demo-collapse__body">
              <p className="dev-controls__note">{t('controls.demoNote')}</p>
              <div className="dev-controls__row">
                <button
                  type="button"
                  className="dev-ctrl-btn dev-ctrl-btn--warning"
                  disabled={isIsolated || !isOnline || isTransitioning || device.health === 'warning'}
                  onClick={() => actions.simulateFault(device.id)}
                >
                  {t('controls.simFault')}
                </button>

                <button
                  type="button"
                  className="dev-ctrl-btn dev-ctrl-btn--warning"
                  disabled={isIsolated || !isOnline || isTransitioning}
                  onClick={() => actions.simulateAbnormalActivity(device.id)}
                >
                  {t('controls.simAbnormal')}
                </button>

                <button
                  type="button"
                  className="dev-ctrl-btn dev-ctrl-btn--danger"
                  disabled={isIsolated || !isOnline || isTransitioning}
                  onClick={() => actions.simulateUnauthorizedAccess(device.id)}
                >
                  {t('controls.simAuth')}
                </button>

                <button
                  type="button"
                  className="dev-ctrl-btn dev-ctrl-btn--restore"
                  disabled={!needsRestore || isTransitioning}
                  onClick={() => actions.restoreDevice(device.id)}
                >
                  {t('controls.restore')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default DeviceControls