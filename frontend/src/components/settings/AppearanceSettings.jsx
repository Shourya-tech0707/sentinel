import { usePreferences } from '../../context/PreferencesContext.jsx'

function AppearanceSettings() {
  const { prefs, updatePrefs, t } = usePreferences()

  const themes = [
    {
      id: 'light',
      label: t('settings.themeLight'),
      sub: t('settings.themeLightSub'),
      swatch: 'set-theme-swatch--light',
    },
    {
      id: 'dark',
      label: t('settings.themeDark'),
      sub: t('settings.themeDarkSub'),
      swatch: 'set-theme-swatch--dark',
    },
  ]

  return (
    <section className="set-card" aria-labelledby="set-appearance-heading">
      <div className="set-section__head">
        <h3 id="set-appearance-heading" className="set-section__title">
          {t('settings.appearance')}
        </h3>
        <p className="set-section__sub">{t('settings.appearanceSub')}</p>
      </div>

      <div className="set-theme-grid set-theme-grid--two" role="radiogroup" aria-label={t('settings.appearance')}>
        {themes.map((item) => (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={prefs.theme === item.id}
            className={`set-theme-card ${prefs.theme === item.id ? 'is-active' : ''}`.trim()}
            onClick={() => updatePrefs({ theme: item.id })}
          >
            <div className={`set-theme-swatch ${item.swatch}`} aria-hidden="true" />
            <strong>{item.label}</strong>
            <span>{item.sub}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

export default AppearanceSettings