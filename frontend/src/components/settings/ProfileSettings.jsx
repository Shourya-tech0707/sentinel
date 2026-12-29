import { useState } from 'react'
import { AVATAR_COLORS, usePreferences } from '../../context/PreferencesContext.jsx'
import { updateProfileRecord } from '../../data/demoProfiles.js'

function getInitials(name = 'Operator') {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'OP'
  )
}

function ProfileSettings({ profile, isBackendMode = false, onUpdateProfile }) {
  const { prefs, updatePrefs, t } = usePreferences()
  const baseName = profile.name || ''
  const baseColor = prefs.avatarColor || '#0066FF'
  const sourceKey = `${baseName}::${baseColor}`
  const [draft, setDraft] = useState({ key: sourceKey, name: baseName, color: baseColor })
  const [error, setError] = useState('')
  const [savedNotice, setSavedNotice] = useState(false)

  const draftName = draft.key === sourceKey ? draft.name : baseName
  const draftColor = draft.key === sourceKey ? draft.color : baseColor
  const setDraftName = (name) => setDraft({ key: sourceKey, name, color: draftColor })
  const setDraftColor = (color) => setDraft({ key: sourceKey, name: draftName, color })

  const isDirty =
    draftName.trim() !== (profile.name || '').trim() ||
    draftColor !== (prefs.avatarColor || '#0066FF')

  const handleSave = async (event) => {
    event.preventDefault()
    const clean = draftName.trim()
    if (clean.length < 2) {
      setError(t('settings.displayNameError'))
      return
    }
    setError('')
    updatePrefs({ avatarColor: draftColor })
    if (!isBackendMode) {
      const updated =
        (await updateProfileRecord(profile.email, { name: clean }).catch(() => null)) || {
          ...profile,
          name: clean,
        }
      onUpdateProfile?.(updated)
    }
    setSavedNotice(true)
    window.setTimeout(() => setSavedNotice(false), 3000)
  }

  const handleCancel = () => {
    setDraftName(profile.name || '')
    setDraftColor(prefs.avatarColor || '#0066FF')
    setError('')
    setSavedNotice(false)
  }

  return (
    <section className="set-card" aria-labelledby="set-profile-heading">
      <div className="set-section__head">
        <h3 id="set-profile-heading" className="set-section__title">
          {t('settings.profile')}
        </h3>
        <p className="set-section__sub">{t('settings.profileSub')}</p>
      </div>

      <form onSubmit={handleSave} className="set-rows">
        <div className="set-profile-top">
          <div className="set-avatar-lg" style={{ background: draftColor }} aria-hidden="true">
            {getInitials(draftName || profile.name)}
          </div>
          <div>
            <span className="set-field">{t('settings.avatarColor')}</span>
            <div className="set-swatches" role="radiogroup" aria-label={t('settings.avatarColor')}>
              {AVATAR_COLORS.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  role="radio"
                  aria-checked={draftColor === swatch.value}
                  aria-label={swatch.label}
                  className={`set-swatch ${draftColor === swatch.value ? 'is-selected' : ''}`.trim()}
                  style={{ background: swatch.value }}
                  onClick={() => {
                    setDraftColor(swatch.value)
                    setSavedNotice(false)
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="set-form-grid">
          <label className="set-field">
            {t('settings.displayName')}
            <input
              type="text"
              value={draftName}
              disabled={isBackendMode}
              readOnly={isBackendMode}
              onChange={(e) => {
                setDraftName(e.target.value)
                setError('')
                setSavedNotice(false)
              }}
              maxLength={60}
            />
            {error && <span className="set-field__error">{error}</span>}
          </label>

          <label className="set-field">
            {t('settings.email')}
            <input type="email" value={profile.email} disabled readOnly />
            <span className="set-field__note">{t('settings.emailNote')}</span>
          </label>
        </div>

        {profile.createdAt && (
          <p className="set-field__note">
            {t('settings.created')}:{' '}
            {new Date(profile.createdAt).toLocaleDateString(undefined, {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </p>
        )}

        <div className="set-actions">
          <button
            type="submit"
            className="dash-action-btn dash-action-btn--primary"
            disabled={!isDirty}
          >
            {t('settings.saveChanges')}
          </button>
          <button
            type="button"
            className="dash-action-btn"
            onClick={handleCancel}
            disabled={!isDirty}
          >
            {t('settings.cancel')}
          </button>
          {savedNotice && <span className="set-saved-msg">{t('settings.saved')}</span>}
        </div>
      </form>
    </section>
  )
}

export default ProfileSettings