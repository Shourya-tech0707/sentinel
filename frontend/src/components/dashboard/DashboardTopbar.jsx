import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { usePreferences } from '../../context/PreferencesContext.jsx'
import { formatRelativeTime } from '../../data/dashboardData.js'
import SentinelNotification from '../SentinelNotification.jsx'
import { DashboardIcon } from './DashboardIcons.jsx'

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

function DashboardTopbar({
  pageTitle,
  profile,
  isBackendMode = false,
  alerts,
  unreadAlerts,
  onMarkRead,
  onMarkAllRead,
  onSelectIncident,
  onOpenAlertsSection,
  onOpenMobileMenu,
  onSignOut,
}) {
  const { prefs, resolvedTheme, toggleTheme, t } = usePreferences()
  const [notifOpen, setNotifOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const notifRef = useRef(null)
  const profileRef = useRef(null)

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifOpen(false)
      }
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false)
      }
    }
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        setNotifOpen(false)
        setProfileOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKey)
    }
  }, [])

  const firstName = profile.name?.trim().split(/\s+/)[0] || 'Operator'
  const recentAlerts = alerts.slice(0, 5)

  return (
    <header className="dash-topbar">
      <div className="dash-topbar__left">
        <button
          type="button"
          className="dash-topbar__menu-btn"
          onClick={onOpenMobileMenu}
          aria-label={t('nav.menu')}
        >
          <DashboardIcon name="menu" size={20} />
        </button>

        <div className="dash-topbar__titles">
          <h1 className="dash-topbar__title">{pageTitle}</h1>
          <p className="dash-topbar__greeting">
            {t('topbar.welcome')} <strong>{firstName}</strong>
          </p>
        </div>
      </div>

      <div className="dash-topbar__right">
        {/* Quick Animated Sun / Moon Theme Toggle (synced with Appearance Settings) */}
        <button
          type="button"
          className={`dash-theme-toggle ${resolvedTheme === 'dark' ? 'is-dark' : ''}`.trim()}
          onClick={toggleTheme}
          aria-label={resolvedTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          title={resolvedTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          <span className="dash-theme-toggle__icon dash-theme-toggle__sun" aria-hidden="true">
            <svg viewBox="0 0 20 20" width="16" height="16" fill="none">
              <circle cx="10" cy="10" r="3.8" stroke="currentColor" strokeWidth="1.7" />
              <path
                d="M10 2V4M10 16V18M2 10H4M16 10H18M4.3 4.3L5.7 5.7M14.3 14.3L15.7 15.7M15.7 4.3L14.3 5.7M5.7 14.3L4.3 15.7"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className="dash-theme-toggle__icon dash-theme-toggle__moon" aria-hidden="true">
            <svg viewBox="0 0 20 20" width="15" height="15" fill="none">
              <path
                d="M16.2 12.6A6.8 6.8 0 0 1 7.4 3.8A7 7 0 1 0 16.2 12.6Z"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </button>

        <span
          className="dash-sim-pill"
          aria-label={isBackendMode ? 'Connected to FastAPI backend' : 'Running in frontend demo mode'}
        >
          <span className="dash-sim-pill__dot" aria-hidden="true" />
          <span>{isBackendMode ? 'Account Mode' : t('topbar.simMode')}</span>
        </span>

        {/* Functional Notification Centre Bell Dropdown */}
        <div className="dash-dropdown-wrap" ref={notifRef}>
          <button
            type="button"
            className="dash-icon-btn"
            onClick={() => {
              setNotifOpen((prev) => !prev)
              setProfileOpen(false)
            }}
            aria-expanded={notifOpen}
            aria-label={`Notifications, ${unreadAlerts} unread`}
          >
            <DashboardIcon name="bell" size={18} />
            {unreadAlerts > 0 && (
              <span className="dash-icon-btn__badge" aria-hidden="true">
                {unreadAlerts}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="dash-dropdown dash-dropdown--notif inc-notif-dropdown" role="menu">
              <div className="dash-dropdown__header">
                <strong>
                  {t('topbar.notifications')} ({unreadAlerts}{' '}
                  {isBackendMode ? 'active' : t('topbar.unread')})
                </strong>
                {unreadAlerts > 0 && onMarkAllRead && (
                  <button
                    type="button"
                    className="dash-dropdown__text-btn"
                    onClick={onMarkAllRead}
                  >
                    {t('topbar.markAllRead')}
                  </button>
                )}
              </div>

              {recentAlerts.length === 0 ? (
                <p className="dash-dropdown__empty">{t('topbar.noNotifications')}</p>
              ) : (
                <ul className="inc-notif-feed">
                  {recentAlerts.map((item) => (
                    <li key={item.id} className="inc-notif-feed__item">
                      <button
                        type="button"
                        className="inc-notif-feed__open"
                        onClick={() => {
                          setNotifOpen(false)
                          if (onSelectIncident) onSelectIncident(item.id)
                        }}
                      >
                        <SentinelNotification
                          sender="SENTINEL"
                          time={formatRelativeTime(item.timestampMs)}
                          title={`${item.incidentId} · ${item.title}`}
                          message={`${item.deviceName} (${item.deviceCode}) — ${item.status}`}
                          risk={item.risk}
                          tone={
                            item.risk === 'Critical' || item.risk === 'High'
                              ? 'security'
                              : item.risk === 'Low'
                                ? 'info'
                                : 'warning'
                          }
                          visible
                          className={`inc-notif-mini ${
                            item.isUnread ? 'inc-notif-mini--unread' : ''
                          }`.trim()}
                        />
                      </button>

                      {item.isUnread && onMarkRead && (
                        <button
                          type="button"
                          className="dash-dropdown__text-btn inc-notif-feed__read"
                          onClick={() => onMarkRead(item.id)}
                        >
                          Mark as read
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <button
                type="button"
                className="dash-dropdown__footer-btn"
                onClick={() => {
                  setNotifOpen(false)
                  onOpenAlertsSection()
                }}
              >
                {t('topbar.viewAllAlerts')}
              </button>
            </div>
          )}
        </div>

        {/* User Profile Dropdown */}
        <div className="dash-dropdown-wrap" ref={profileRef}>
          <button
            type="button"
            className="dash-user-trigger"
            onClick={() => {
              setProfileOpen((prev) => !prev)
              setNotifOpen(false)
            }}
            aria-expanded={profileOpen}
            aria-label="Open profile menu"
          >
            <span
              className="dash-avatar dash-avatar--sm"
              style={{ background: prefs.avatarColor || '#0066FF' }}
            >
              {getInitials(profile.name)}
            </span>
            <span className="dash-user-trigger__name">{firstName}</span>
          </button>

          {profileOpen && (
            <div className="dash-dropdown dash-dropdown--profile" role="menu">
              <div className="dash-dropdown__profile-head">
                <strong>{profile.name}</strong>
                <span>{profile.email}</span>
                <span className="dash-dropdown__demo-note">
                  {isBackendMode ? 'Registered Account' : t('topbar.demoProfile')}
                </span>
              </div>
              <Link
                to="/"
                className="dash-dropdown__menu-item"
                onClick={() => setProfileOpen(false)}
              >
                <DashboardIcon name="home" size={16} />
                <span>{t('nav.returnHome')}</span>
              </Link>
              <button
                type="button"
                className="dash-dropdown__menu-item dash-dropdown__menu-item--danger"
                onClick={() => {
                  setProfileOpen(false)
                  onSignOut()
                }}
              >
                <DashboardIcon name="logout" size={16} />
                <span>{t('nav.logout')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

export default DashboardTopbar
