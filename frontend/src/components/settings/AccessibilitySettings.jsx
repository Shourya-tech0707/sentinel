import { usePreferences } from '../../context/PreferencesContext.jsx'

function AccessibilitySettings() {
  const { prefs, updatePrefs, t } = usePreferences()

  const sizes = [
    { id: 'normal', label: t('settings.textNormal') },
    { id: 'large', label: t('settings.textLarge') },
    { id: 'xlarge', label: t('settings.textXLarge') },
  ]

  return (
    <section className="set-card" aria-labelledby="set-access-heading">
      <div className="set-section__head">
        <h3 id="set-access-heading" className="set-section__title">
          {t('settings.accessibility')}
        </h3>
        <p className="set-section__sub">{t('settings.accessibilitySub')}</p>
      </div>

      <div className="set-rows">
        <div className="set-row">
          <div>
            <strong>{t('settings.textSize')}</strong>
          </div>
          <div className="set-seg" role="radiogroup" aria-label={t('settings.textSize')}>
            {sizes.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={prefs.textSize === s.id}
                className={`set-seg-btn ${prefs.textSize === s.id ? 'is-active' : ''}`.trim()}
                onClick={() => updatePrefs({ textSize: s.id })}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="set-row">
          <div>
            <strong>{t('settings.reduceMotion')}</strong>
            <p>{t('settings.reduceMotionSub')}</p>
          </div>
          <label className="set-switch">
            <input
              type="checkbox"
              checked={prefs.reduceMotion}
              onChange={(e) => updatePrefs({ reduceMotion: e.target.checked })}
            />
            <span className="set-switch__track" aria-hidden="true" />
          </label>
        </div>
      </div>
    </section>
  )
}

export default AccessibilitySettings