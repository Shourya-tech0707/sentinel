import SentinelLogo from '../components/SentinelLogo.jsx'
import '../styles/intro.css'

function WelcomePage({ onReplay }) {
  return (
    <main className="welcome-page">
      <section className="welcome-page__card" aria-label="SENTINEL welcome page">
        <div className="welcome-page__logo">
          <SentinelLogo size={184} animated />
        </div>

        <h1 className="welcome-page__title">SENTINEL</h1>

        <p className="welcome-page__tagline">
          Monitor. Detect. Alert. Protect.
        </p>

        <span className="welcome-page__divider" aria-hidden="true" />

        <p className="welcome-page__description">
          AI-Powered IoT Security Guardian.
        </p>

        <button
          type="button"
          className="welcome-replay-btn"
          onClick={onReplay}
        >
          <svg viewBox="0 0 18 18" fill="none" width="15" height="15" aria-hidden="true">
            <path
              d="M3.2 9A5.8 5.8 0 1 1 4.9 13.1"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <path
              d="M3.2 5.4V9H6.8"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Replay Intro</span>
        </button>
      </section>
    </main>
  )
}

export default WelcomePage
