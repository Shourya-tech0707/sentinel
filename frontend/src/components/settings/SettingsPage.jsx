import { useState } from 'react'
import { createPortal } from 'react-dom'
import { usePreferences } from '../../context/PreferencesContext.jsx'
import AccessibilitySettings from './AccessibilitySettings.jsx'
import AppearanceSettings from './AppearanceSettings.jsx'
import NotificationSettings from './NotificationSettings.jsx'
import ProfileSettings from './ProfileSettings.jsx'

function SettingsPage({
  profile,
  isBackendMode = false,
  onUpdateProfile,
  onSignOut,
  onPreviewNotification,
}) {
  const { prefs, updatePrefs, resetPrefs, t } = usePreferences()
  const [confirmResetOpen, setConfirmResetOpen] = useState(false)

  return (
    <div className="set-page">
      <div className="set-header">
        <div>
          <h2>{t('settings.title')}</h2>
          <p>{t('settings.subtitle')}</p>
        </div>
      </div>

      {/* 1. My Profile */}
      <ProfileSettings
        profile={profile}
        isBackendMode={isBackendMode}
        onUpdateProfile={onUpdateProfile}
      />

      {/* 2. Appearance */}
      <AppearanceSettings />

      {/* 3. Notifications */}
      <NotificationSettings onPreviewNotification={onPreviewNotification} />

      {/* 4. Accessibility */}
      <AccessibilitySettings />

      {/* 5. Demo Preferences (Explore Demo only) */}
      {!isBackendMode && (
        <section className="set-card" aria-labelledby="set-demo-heading">
          <div className="set-section__head">
            <h3 id="set-demo-heading" className="set-section__title">
              {t('settings.demo')}
            </h3>
            <p className="set-section__sub">{t('settings.demoSub')}</p>
          </div>

          <div className="set-row">
            <div>
              <strong>{t('settings.showDemoControls')}</strong>
              <p>{t('settings.showDemoControlsSub')}</p>
            </div>
            <label className="set-switch">
              <input
                type="checkbox"
                checked={prefs.showDemoControls}
                onChange={(e) => updatePrefs({ showDemoControls: e.target.checked })}
              />
              <span className="set-switch__track" aria-hidden="true" />
            </label>
          </div>
        </section>
      )}

      {/* 7. Account */}
      <section className="set-card" aria-labelledby="set-account-heading">
        <div className="set-section__head">
          <h3 id="set-account-heading" className="set-section__title">
            {t('settings.account')}
          </h3>
          <p className="set-section__sub">{t('settings.accountSub')}</p>
        </div>

        <div className="set-row">
          <div>
            <strong>{profile.name}</strong>
            <p>{profile.email}</p>
          </div>
          <button
            type="button"
            className="dash-action-btn dash-action-btn--danger"
            onClick={onSignOut}
          >
            {t('nav.logout')}
          </button>
        </div>

        <div className="set-actions">
          <button
            type="button"
            className="dash-action-btn"
            onClick={() => setConfirmResetOpen(true)}
          >
            {t('settings.restoreDefaults')}
          </button>
        </div>
      </section>

      {/* Restore Default Preferences Confirmation Dialog */}
      {confirmResetOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="set-modal-backdrop"
            role="presentation"
            onClick={() => setConfirmResetOpen(false)}
          >
            <div
              className="set-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="restore-prefs-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="restore-prefs-title">{t('settings.restoreConfirmTitle')}</h3>
              <p>{t('settings.restoreConfirmBody')}</p>
              <div className="set-actions">
                <button
                  type="button"
                  className="dash-action-btn dash-action-btn--primary"
                  onClick={() => {
                    resetPrefs()
                    setConfirmResetOpen(false)
                  }}
                >
                  {t('settings.confirmRestore')}
                </button>
                <button
                  type="button"
                  className="dash-action-btn"
                  onClick={() => setConfirmResetOpen(false)}
                >
                  {t('settings.cancel')}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default SettingsPage