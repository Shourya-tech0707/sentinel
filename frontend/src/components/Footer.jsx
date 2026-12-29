import { Link } from 'react-router-dom'
import { NAV_LINKS } from '../data/landingContent.js'
import SentinelLogo from './SentinelLogo.jsx'

function Footer({ onReplay }) {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__brand">
          <div className="site-footer__logo-row">
            <SentinelLogo size={34} animated={false} />
            <span className="site-footer__wordmark">SENTINEL</span>
          </div>
          <p className="site-footer__tagline">Monitor. Detect. Alert. Protect.</p>
          <p className="site-footer__desc">AI-Powered IoT Security Guardian.</p>
        </div>

        <div className="site-footer__nav-group">
          <h3 className="site-footer__heading">Navigation</h3>
          <ul className="site-footer__links">
            {NAV_LINKS.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="site-footer__link">
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/login" className="site-footer__link">
                Login
              </Link>
            </li>
          </ul>
        </div>

        <div className="site-footer__action-group">
          <h3 className="site-footer__heading">Interactive Intro</h3>
          <p className="site-footer__note">
            Revisit the 6-second simulated IoT security overview anytime.
          </p>
          <button
            type="button"
            className="site-footer__replay-btn"
            onClick={onReplay}
          >
            <svg viewBox="0 0 18 18" fill="none" width="14" height="14" aria-hidden="true">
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
        </div>
      </div>

      <div className="site-footer__bottom">
        <span>AI-Powered IoT Security Guardian</span>
        <span className="site-footer__bottom-accent">CODEFORT National Hackathon 2027</span>
      </div>
    </footer>
  )
}

export default Footer
