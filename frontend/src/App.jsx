import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import InteractiveBackground from './components/InteractiveBackground.jsx'
import Navbar from './components/Navbar.jsx'
import { DEMO_PROFILE, restoreSession, saveSession } from './data/demoProfiles.js'
import { INTRO_STORAGE_KEY } from './data/simulatedDevices.js'
import AboutPage from './pages/AboutPage.jsx'
import DevicesPage from './pages/DevicesPage.jsx'
import HomePage from './pages/HomePage.jsx'
import IntroPage from './pages/IntroPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import { fetchCurrentUser, performLogout } from './services/authService.js'
import './styles/site.css'

const hosted = import.meta.env.VITE_ACCOUNT_ONLY === 'true'
const MODE_STORAGE_KEY = 'sentinel.session.mode'

// Code-split authenticated dashboard (includes Recharts) so public pages load faster
const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'))

function hasCompletedIntro() {
  if (hosted) return true
  try {
    return window.sessionStorage.getItem(INTRO_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

function getStoredMode() {
  if (hosted) return null
  try {
    return window.sessionStorage.getItem(MODE_STORAGE_KEY)
  } catch {
    return null
  }
}

function setStoredMode(mode) {
  try {
    if (mode) window.sessionStorage.setItem(MODE_STORAGE_KEY, mode)
    else window.sessionStorage.removeItem(MODE_STORAGE_KEY)
  } catch {
    // Ignore storage restrictions
  }
}

function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])

  return null
}

function AppShell() {
  const [introDone, setIntroDone] = useState(hasCompletedIntro)
  const [replayKey, setReplayKey] = useState(0)
  const navigate = useNavigate()
  const location = useLocation()

  // undefined = checking session, null = signed out, object = active profile
  const [profile, setProfile] = useState(undefined)
  const [authMode, setAuthMode] = useState(null) // 'backend' | 'demo' | null
  const [backendUnavailable, setBackendUnavailable] = useState(false)
  const [logoutState, setLogoutState] = useState('idle') // 'idle' | 'pending' | 'error'
  const [logoutError, setLogoutError] = useState('')
  const logoutInFlightRef = useRef(false)

  const checkSession = useCallback(async () => {
    setBackendUnavailable(false)

    // If the user explicitly entered Explore Demo in this tab, restore demo locally
    // without touching the real backend auth endpoint.
    if (getStoredMode() === 'demo') {
      const demoUser = (await restoreSession().catch(() => null)) || DEMO_PROFILE
      setProfile(demoUser)
      setAuthMode('demo')
      return
    }

    try {
      const user = await fetchCurrentUser()
      setProfile(user)
      setAuthMode('backend')
      setStoredMode('backend')
    } catch (err) {
      if (err?.isNetwork || err?.status === 503) {
        setBackendUnavailable(true)
      }
      // Never silently fall back to demo mode when real session check fails
      setProfile(null)
      setAuthMode(null)
      setStoredMode(null)
    }
  }, [])

  useEffect(() => {
    let active = true
    const runInitialCheck = async () => {
      if (getStoredMode() === 'demo') {
        const demoUser = (await restoreSession().catch(() => null)) || DEMO_PROFILE
        if (!active) return
        setProfile(demoUser)
        setAuthMode('demo')
        return
      }

      try {
        const user = await fetchCurrentUser()
        if (!active) return
        setProfile(user)
        setAuthMode('backend')
        setStoredMode('backend')
      } catch (err) {
        if (!active) return
        if (err?.isNetwork || err?.status === 503) {
          setBackendUnavailable(true)
        }
        setProfile(null)
        setAuthMode(null)
        setStoredMode(null)
      }
    }
    runInitialCheck()
    return () => {
      active = false
    }
  }, [])

  const handleBackendSignIn = useCallback(
    (user) => {
      try {
        saveSession(null)
      } catch {
        // Ignore storage errors
      }
      setBackendUnavailable(false)
      setProfile(user)
      setAuthMode('backend')
      setStoredMode('backend')
      navigate('/dashboard', { replace: true })
    },
    [navigate],
  )

  const handleExploreDemo = useCallback(() => {
    try {
      saveSession(DEMO_PROFILE.email, false)
    } catch {
      // Demo still works in memory if storage is disabled
    }
    setProfile(DEMO_PROFILE)
    setAuthMode('demo')
    setStoredMode('demo')
    navigate('/dashboard', { replace: true })
  }, [navigate])

  const handleSignOut = useCallback(async () => {
    if (logoutInFlightRef.current) return
    setLogoutError('')
    setLogoutState('pending')

    const result = await performLogout({
      authMode,
      clearDemoSession: () => saveSession(null),
      inFlightRef: logoutInFlightRef,
    })

    if (result.skipped) return

    if (!result.ok) {
      setLogoutError(result.error)
      setLogoutState('error')
      return
    }

    setLogoutState('idle')
    setLogoutError('')
    setProfile(null)
    setAuthMode(null)
    setStoredMode(null)
    navigate('/login', { replace: true })
  }, [authMode, navigate])

  const handleCancelLogoutError = useCallback(() => {
    setLogoutError('')
    setLogoutState('idle')
  }, [])

  const handleUnauthorized = useCallback(() => {
    setProfile(null)
    setAuthMode(null)
    setStoredMode(null)
    navigate('/login', { replace: true })
  }, [navigate])

  const handleCompleteIntro = useCallback(() => {
    try {
      window.sessionStorage.setItem(INTRO_STORAGE_KEY, 'true')
    } catch {
      // Ignore storage errors
    }
    setIntroDone(true)
  }, [])

  const handleReplayIntro = useCallback(() => {
    try {
      window.sessionStorage.removeItem(INTRO_STORAGE_KEY)
    } catch {
      // Ignore storage errors
    }
    setReplayKey((prev) => prev + 1)
    setIntroDone(false)
    navigate('/', { replace: true })
  }, [navigate])

  const isDashboardRoute = location.pathname === '/dashboard'

  // Page-specific background intensity (seamless transition, never restarts canvas)
  const bgIntensity = !introDone
    ? 'intro'
    : location.pathname === '/'
      ? 'full'
      : location.pathname === '/login'
        ? 'moderate'
        : isDashboardRoute
          ? 'minimal'
          : 'subtle'

  const authLoadingFallback = (
    <main className="access-page">
      <div className="access-shell" style={{ placeItems: 'center', padding: '3rem' }}>
        <p style={{ fontWeight: 600, opacity: 0.7 }}>Checking session…</p>
      </div>
    </main>
  )

  const loginElement =
    profile === undefined ? (
      authLoadingFallback
    ) : profile ? (
      <Navigate to="/dashboard" replace />
    ) : (
      <LoginPage
        onBackendSignIn={handleBackendSignIn}
        onExploreDemo={hosted ? undefined : handleExploreDemo}
        backendUnavailable={backendUnavailable}
        onRetryBackend={checkSession}
        onReplay={handleReplayIntro}
      />
    )

  const logoutOverlay =
    logoutState === 'pending' ? (
      <main className="access-page" aria-busy="true" aria-live="polite">
        <div className="access-shell" style={{ placeItems: 'center', padding: '3rem' }}>
          <p style={{ fontWeight: 600, opacity: 0.85 }}>Signing out safely…</p>
        </div>
      </main>
    ) : logoutState === 'error' ? (
      <main className="access-page" aria-live="assertive">
        <div
          className="access-shell"
          style={{
            display: 'grid',
            placeItems: 'center',
            gap: '1rem',
            padding: '2.5rem',
            textAlign: 'center',
            maxWidth: '460px',
            margin: '0 auto',
          }}
        >
          <h1 style={{ fontSize: '1.35rem', margin: 0 }}>Could not confirm logout</h1>
          <p role="alert" style={{ opacity: 0.85, margin: 0 }}>
            {logoutError || 'Network or server error prevented confirming sign out.'}
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn-primary"
              onClick={handleSignOut}
              autoFocus
            >
              Retry Logout
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleCancelLogoutError}
            >
              Return to Dashboard
            </button>
          </div>
        </div>
      </main>
    ) : null

  const dashboardElement =
    logoutOverlay ? (
      logoutOverlay
    ) : profile === undefined ? (
      authLoadingFallback
    ) : profile ? (
      <Suspense fallback={authLoadingFallback}>
        <DashboardPage
          key={`${authMode}-${profile.email}`}
          profile={profile}
          authMode={authMode || 'demo'}
          onUpdateProfile={setProfile}
          onSignOut={handleSignOut}
          onUnauthorized={handleUnauthorized}
        />
      </Suspense>
    ) : (
      <Navigate to="/login" replace />
    )

  return (
    <>
      {/* Persistent Liquid Aurora + Magnetic Waves background lives above routes */}
      <InteractiveBackground intensity={bgIntensity} />

      {!introDone ? (
        <IntroPage
          key={replayKey}
          onComplete={handleCompleteIntro}
          onReplay={handleReplayIntro}
        />
      ) : (
        <>
          <ScrollToTop />

          {/* Use public floating Navbar only on public routes; /dashboard uses its own sidebar + topbar */}
          {!hosted && !isDashboardRoute && <Navbar signedIn={Boolean(profile)} />}

          <div key={location.pathname} className="route-transition">
            <Routes>
              {hosted && <Route path="*" element={<Navigate to="/login" replace />} />}
              {!hosted && <>
              <Route path="/" element={<HomePage onReplay={handleReplayIntro} />} />
              <Route path="/about" element={<AboutPage onReplay={handleReplayIntro} />} />
              <Route path="/devices" element={<DevicesPage onReplay={handleReplayIntro} />} />
              <Route path="*" element={<Navigate to="/" replace />} />
              </>}
              <Route path="/login" element={loginElement} />
              <Route path="/dashboard" element={dashboardElement} />
            </Routes>
          </div>
        </>
      )}
    </>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  )
}

export default App
