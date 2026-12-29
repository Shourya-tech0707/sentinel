import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  clearPreferences,
  loadPreferences,
  savePreferences,
} from '../data/demoProfiles.js'
// Translation files (en.js & hi.js) are preserved for future development;
// Milestone 15.1 displays the entire interface in English.
import en from '../translations/en.js'

export const AVATAR_COLORS = [
  { id: 'blue', label: 'Electric Blue', value: '#0066FF' },
  { id: 'cyan', label: 'Cyan', value: '#0891B2' },
  { id: 'violet', label: 'Soft Violet', value: '#7C3AED' },
  { id: 'emerald', label: 'Emerald', value: '#059669' },
  { id: 'amber', label: 'Warm Amber', value: '#D97706' },
  { id: 'slate', label: 'Deep Slate', value: '#334155' },
]

export const DEFAULT_PREFERENCES = {
  theme: 'light', // 'light' | 'dark'
  language: 'en', // Temporarily locked to English while Hindi is postponed
  avatarColor: '#0066FF',
  textSize: 'normal', // 'normal' | 'large' | 'xlarge'
  reduceMotion: false,
  inAppNotifications: true,
  notificationSounds: false,
  highPriorityOnly: false,
  showDemoControls: false,
}

const PreferencesContext = createContext(null)

function getSystemPrefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(587.33, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14)
    gain.gain.setValueAtTime(0.001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.07, ctx.currentTime + 0.04)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.34)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.36)
    osc.onended = () => ctx.close().catch(() => {})
  } catch {
    // Ignore audio context restrictions
  }
}

export function PreferencesProvider({ profileEmail, children }) {
  const [prefs, setPrefs] = useState(DEFAULT_PREFERENCES)
  const [hydrated, setHydrated] = useState(false)
  const [osReducedMotion, setOsReducedMotion] = useState(getSystemPrefersReducedMotion)

  useEffect(() => {
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMotion = (e) => setOsReducedMotion(e.matches)
    motionMq.addEventListener('change', onMotion)
    return () => motionMq.removeEventListener('change', onMotion)
  }, [])

  // Load saved per-profile preferences from IndexedDB v4.
  // Older profiles with theme='system' default to 'light'; language='hi' displays English.
  useEffect(() => {
    let active = true
    setHydrated(false)
    if (!profileEmail) {
      setPrefs(DEFAULT_PREFERENCES)
      setHydrated(true)
      return undefined
    }

    loadPreferences(profileEmail)
      .catch(() => null)
      .then((saved) => {
        if (!active) return
        if (saved && typeof saved === 'object') {
          const safeTheme = saved.theme === 'dark' ? 'dark' : 'light'
          setPrefs({
            ...DEFAULT_PREFERENCES,
            theme: safeTheme,
            language: 'en',
            avatarColor: saved.avatarColor || DEFAULT_PREFERENCES.avatarColor,
            textSize: ['normal', 'large', 'xlarge'].includes(saved.textSize)
              ? saved.textSize
              : DEFAULT_PREFERENCES.textSize,
            reduceMotion: Boolean(saved.reduceMotion),
            inAppNotifications:
              typeof saved.inAppNotifications === 'boolean'
                ? saved.inAppNotifications
                : DEFAULT_PREFERENCES.inAppNotifications,
            notificationSounds: Boolean(saved.notificationSounds),
            highPriorityOnly: Boolean(saved.highPriorityOnly),
            showDemoControls: Boolean(saved.showDemoControls),
          })
        } else {
          setPrefs(DEFAULT_PREFERENCES)
        }
        setHydrated(true)
      })

    return () => {
      active = false
    }
  }, [profileEmail])

  const resolvedTheme = prefs.theme === 'dark' ? 'dark' : 'light'
  const effectiveReduceMotion = prefs.reduceMotion || osReducedMotion

  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-theme', resolvedTheme)
    root.setAttribute('data-text-size', prefs.textSize)
    root.setAttribute('data-reduce-motion', effectiveReduceMotion ? 'true' : 'false')
    root.setAttribute('lang', 'en')
  }, [resolvedTheme, prefs.textSize, effectiveReduceMotion])

  useEffect(() => {
    return () => {
      const root = document.documentElement
      root.removeAttribute('data-theme')
      root.removeAttribute('data-text-size')
      root.removeAttribute('data-reduce-motion')
      root.setAttribute('lang', 'en')
    }
  }, [])

  const updatePrefs = useCallback(
    (patch) => {
      setPrefs((prev) => {
        const next = {
          ...prev,
          ...patch,
          theme: patch.theme !== undefined ? (patch.theme === 'dark' ? 'dark' : 'light') : prev.theme,
          language: 'en',
        }
        if (profileEmail) {
          savePreferences(profileEmail, next).catch(() => {})
        }
        return next
      })
    },
    [profileEmail],
  )

  const toggleTheme = useCallback(() => {
    setPrefs((prev) => {
      const nextTheme = prev.theme === 'dark' ? 'light' : 'dark'
      const next = { ...prev, theme: nextTheme, language: 'en' }
      if (profileEmail) {
        savePreferences(profileEmail, next).catch(() => {})
      }
      return next
    })
  }, [profileEmail])

  const resetPrefs = useCallback(() => {
    setPrefs(DEFAULT_PREFERENCES)
    if (profileEmail) {
      clearPreferences(profileEmail).catch(() => {})
    }
  }, [profileEmail])

  const t = useCallback((key, fallback) => en[key] ?? fallback ?? key, [])

  const value = useMemo(
    () => ({
      prefs,
      hydrated,
      resolvedTheme,
      effectiveReduceMotion,
      updatePrefs,
      toggleTheme,
      resetPrefs,
      t,
      playNotificationTone: () => {
        if (prefs.notificationSounds) playGentleChime()
      },
    }),
    [prefs, hydrated, resolvedTheme, effectiveReduceMotion, updatePrefs, toggleTheme, resetPrefs, t],
  )

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext)
  if (ctx) return ctx
  return {
    prefs: DEFAULT_PREFERENCES,
    hydrated: true,
    resolvedTheme: 'light',
    effectiveReduceMotion: false,
    updatePrefs: () => {},
    toggleTheme: () => {},
    resetPrefs: () => {},
    t: (key, fallback) => en[key] ?? fallback ?? key,
    playNotificationTone: () => {},
  }
}