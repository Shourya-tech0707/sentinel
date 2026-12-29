import { useState } from 'react'
import Footer from '../components/Footer.jsx'
import { DeviceArtwork } from '../components/IoTDevice.jsx'
import SentinelLogo from '../components/SentinelLogo.jsx'
import { loginAccount, registerAccount } from '../services/authService.js'
import '../styles/login.css'

const network = [
  { id: 'smart-camera', name: 'Camera', x: 23, y: 20 },
  { id: 'smart-lock', name: 'Smart lock', x: 77, y: 20 },
  { id: 'temperature-sensor', name: 'Sensor', x: 23, y: 78 },
  { id: 'energy-meter', name: 'Energy meter', x: 77, y: 78 },
]

function NetworkPreview() {
  return (
    <div className="access-network" aria-hidden="true">
      <svg className="access-wires" viewBox="0 0 100 100" preserveAspectRatio="none">
        {network.map(({ id, x, y }) => (
          <g key={id}>
            <path d={`M${x} ${y} V${(y + 50) / 2} L50 50`} />
            <path className="access-pulse" d={`M${x} ${y} V${(y + 50) / 2} L50 50`} />
          </g>
        ))}
      </svg>
      <div className="access-hub"><SentinelLogo size={78} animated={false} /></div>
      {network.map(({ id, name, x, y }) => (
        <div key={id} className="access-node" style={{ left: x + '%', top: y + '%' }}>
          <svg viewBox="0 0 132 118" fill="none">
            <DeviceArtwork deviceId={id} accent="#0066ff" />
          </svg>
          <span>{name}</span>
        </div>
      ))}
    </div>
  )
}

export default function LoginPage({
  onBackendSignIn,
  onExploreDemo,
  backendUnavailable = false,
  onRetryBackend,
  onReplay,
}) {
  const [registering, setRegistering] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [pending, setPending] = useState(false)

  function switchMode() {
    setRegistering((prev) => !prev)
    setError('')
    setSuccessMsg('')
    setPassword('')
    setConfirmPassword('')
    setShowPassword(false)
  }

  async function submit(event) {
    event.preventDefault()
    if (pending) return

    const cleanEmail = email.trim()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setError('Enter a valid email address.')
      return
    }

    if (registering) {
      if (name.trim().length < 2) {
        setError('Full name must be at least 2 characters.')
        return
      }
      if (password.length < 15 || password.length > 128) {
        setError('Password must be between 15 and 128 characters.')
        return
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.')
        return
      }
    } else if (!password) {
      setError('Enter your password.')
      return
    }

    setPending(true)
    setError('')
    setSuccessMsg('')

    try {
      if (registering) {
        await registerAccount({ name, email: cleanEmail, password })
        // Redirect cleanly to Sign in after successful registration (never store password)
        setRegistering(false)
        setPassword('')
        setConfirmPassword('')
        setShowPassword(false)
        setSuccessMsg('Account created successfully. Please sign in with your password.')
      } else {
        const user = await loginAccount({ email: cleanEmail, password })
        setPassword('')
        onBackendSignIn(user)
      }
    } catch (err) {
      setError(err?.message || 'Unable to connect to SENTINEL services. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="site-page">
      <main className="access-page">
        <div className="access-shell">
          <div className="access-art">
            <div className="access-heading">
              <p className="access-kicker">IoT security</p>
              <h2>One view of your<br />connected world.</h2>
            </div>
            <NetworkPreview />
          </div>

          <section className="access-form" aria-labelledby="access-title">
            <h1 id="access-title">{registering ? 'Create account' : 'Welcome back'}</h1>
            <p>
              {registering
                ? 'Create an account to register and monitor your devices.'
                : 'Sign in to manage your devices and review alerts.'}
            </p>

            {backendUnavailable && (
              <div
                role="alert"
                style={{
                  padding: '0.68rem 0.85rem',
                  borderRadius: '12px',
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  marginBottom: '0.9rem',
                  fontSize: '0.84rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.6rem',
                }}
              >
                <span>Unable to connect to SENTINEL services. Please try again.</span>
                {onRetryBackend && (
                  <button
                    type="button"
                    onClick={onRetryBackend}
                    style={{
                      padding: '0.28rem 0.62rem',
                      borderRadius: '8px',
                      border: '1px solid rgba(15, 23, 42, 0.18)',
                      background: '#FFFFFF',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {successMsg && (
              <p
                role="status"
                style={{
                  padding: '0.65rem 0.85rem',
                  borderRadius: '12px',
                  background: 'rgba(16, 185, 129, 0.13)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  color: '#047857',
                  fontWeight: 600,
                  marginBottom: '0.9rem',
                  fontSize: '0.85rem',
                }}
              >
                {successMsg}
              </p>
            )}

            <form onSubmit={submit} onChange={() => setError('')}>
              {registering && (
                <label>
                  Full name
                  <input
                    required
                    minLength={2}
                    maxLength={60}
                    value={name}
                    placeholder="Alex Rivera"
                    autoComplete="name"
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
              )}

              <label>
                Email address
                <input
                  required
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                  value={email}
                  placeholder="you@example.com"
                  spellCheck={false}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>

              <div>
                <label htmlFor="auth-password">Password</label>
                <div className="access-secret">
                  <input
                    id="auth-password"
                    required
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={registering ? 'new-password' : 'current-password'}
                    value={password}
                    maxLength={128}
                    aria-describedby={registering ? 'password-hint' : undefined}
                    placeholder={registering ? '15–128 characters (spaces allowed)' : 'Enter password'}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button type="button" onClick={() => setShowPassword((prev) => !prev)}>
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              {registering && (
                <>
                  <p id="password-hint" style={{ fontSize: '0.76rem', opacity: 0.72 }}>
                    Use a passphrase between 15 and 128 characters. Spaces and Unicode are allowed.
                  </p>
                  <label>
                    Confirm password
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      maxLength={128}
                      placeholder="Re-enter your passphrase"
                      onChange={(event) => setConfirmPassword(event.target.value)}
                    />
                  </label>
                </>
              )}

              {error && <p role="alert">{error}</p>}

              <button className="access-primary" disabled={pending}>
                {pending
                  ? registering
                    ? 'Creating account…'
                    : 'Signing in…'
                  : registering
                    ? 'Create account'
                    : 'Sign in'}
              </button>
            </form>

            {onExploreDemo && (
            <button
              type="button"
              className="access-preview"
              disabled={pending}
              onClick={onExploreDemo}
            >
              Explore demo →
            </button>
            )}

            <p className="access-switch">
              {registering ? 'Already have an account? ' : 'New to SENTINEL? '}
              <button type="button" onClick={switchMode} disabled={pending}>
                {registering ? 'Sign in' : 'Create account'}
              </button>
            </p>
          </section>
        </div>
      </main>
      {onExploreDemo && <Footer onReplay={onReplay} />}
    </div>
  )
}
