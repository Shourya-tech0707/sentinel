import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { NAV_LINKS } from '../data/landingContent.js'
import SentinelLogo from './SentinelLogo.jsx'

function Navbar({ signedIn }) {
  const destination = signedIn ? '/dashboard' : '/login'
  const action = signedIn ? 'Dashboard' : 'Login'
  const location = useLocation()
  const [menuOpenForPath, setMenuOpenForPath] = useState(null)
  const menuOpen = menuOpenForPath === location.pathname
  const setMenuOpen = (next) => {
    setMenuOpenForPath((prev) => {
      const current = prev === location.pathname
      const resolved = typeof next === 'function' ? next(current) : next
      return resolved ? location.pathname : null
    })
  }
  const [scrolled, setScrolled] = useState(false)

  // Subtle depth lift after scrolling down
  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 18)
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // Close mobile menu with Escape
  useEffect(() => {
    if (!menuOpen) return undefined
    const handleKey = (event) => {
      if (event.key === 'Escape') setMenuOpenForPath(null)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [menuOpen])

  return (
    <header className={`navbar-wrap ${scrolled ? 'navbar-wrap--scrolled' : ''}`.trim()}>
      <nav className="navbar" aria-label="Main navigation">
        <Link to="/" className="navbar__brand" aria-label="SENTINEL home">
          <SentinelLogo size={32} animated={false} />
          <span className="navbar__wordmark">SENTINEL</span>
        </Link>

        {/* Desktop navigation links with animated active pill */}
        <ul className="navbar__links">
          {NAV_LINKS.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `navbar__link ${isActive ? 'navbar__link--active' : ''}`.trim()
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>

        <div className="navbar__actions">
          <Link to={destination} className="navbar__login-btn">
            <span>{action}</span>
            <svg viewBox="0 0 16 16" fill="none" width="14" height="14" aria-hidden="true">
              <path
                d="M3.5 8H12.5M9 4.5L12.5 8L9 11.5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Link>

          <button
            type="button"
            className="navbar__menu-toggle"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-menu"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {menuOpen ? (
              <svg viewBox="0 0 20 20" fill="none" width="20" height="20" aria-hidden="true">
                <path
                  d="M5 5L15 15M15 5L5 15"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" fill="none" width="20" height="20" aria-hidden="true">
                <path
                  d="M3.5 6H16.5M3.5 10H16.5M3.5 14H16.5"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </button>
        </div>
      </nav>

      {/* Responsive mobile dropdown menu */}
      <div
        id="mobile-nav-menu"
        className={`navbar-mobile ${menuOpen ? 'navbar-mobile--open' : ''}`.trim()}
        aria-hidden={!menuOpen}
      >
        <ul className="navbar-mobile__links">
          {NAV_LINKS.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.to === '/'}
                tabIndex={menuOpen ? 0 : -1}
                className={({ isActive }) =>
                  `navbar-mobile__link ${isActive ? 'navbar-mobile__link--active' : ''}`.trim()
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
        <Link
          to={destination}
          tabIndex={menuOpen ? 0 : -1}
          className="navbar__login-btn navbar-mobile__login"
        >
          <span>{action}</span>
          <svg viewBox="0 0 16 16" fill="none" width="14" height="14" aria-hidden="true">
            <path
              d="M3.5 8H12.5M9 4.5L12.5 8L9 11.5"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
      </div>
    </header>
  )
}

export default Navbar
