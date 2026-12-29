import { usePreferences } from '../../context/PreferencesContext.jsx'

function ToggleRow({ label, sub, checked, onChange, disabled = false }) {
  return (
    <div className="set-row">
      <div>
        <strong>{label}</strong>
        <p>{sub}</p>
      </div>
      <label className="set-switch">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="set-switch__track" aria-hidden="true" />
      </label>
    </div>
  )
}

function NotificationSettings({ onPreviewNotification }) {
  const { prefs, updatePrefs, playNotificationTone, t } = usePreferences()

  const handlePreview = () => {
    if (prefs.notificationSounds) playNotificationTone()
    onPreviewNotification?.()
  }

  return (
    <section className="set-card" aria-labelledby="set-notif-heading">
      <div className="set-section__head">
        <h3 id="set-notif-heading" className="set-section__title">
          {t('settings.notifications')}
        </h3>
        <p className="set-section__sub">{t('settings.notificationsSub')}</p>
      </div>

      <div className="set-rows">
        <ToggleRow
          label={t('settings.inAppPopups')}
          sub={t('settings.inAppPopupsSub')}
          checked={prefs.inAppNotifications}
          onChange={(val) => updatePrefs({ inAppNotifications: val })}
        />

        <ToggleRow
          label={t('settings.notifSounds')}
          sub={t('settings.notifSoundsSub')}
          checked={prefs.notificationSounds}
          onChange={(val) => updatePrefs({ notificationSounds: val })}
        />

        <ToggleRow
          label={t('settings.highPriorityOnly')}
          sub={t('settings.highPriorityOnlySub')}
          checked={prefs.highPriorityOnly}
          disabled={!prefs.inAppNotifications}
          onChange={(val) => updatePrefs({ highPriorityOnly: val })}
        />
      </div>

      <div>
        <button type="button" className="dash-action-btn" onClick={handlePreview}>
          {t('settings.previewNotif')}
        </button>
      </div>
    </section>
  )
}

export default NotificationSettings