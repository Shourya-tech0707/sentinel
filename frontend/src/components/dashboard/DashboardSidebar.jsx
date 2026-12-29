import { Link } from 'react-router-dom'
import { usePreferences } from '../../context/PreferencesContext.jsx'
import { DASHBOARD_SECTIONS } from '../../data/dashboardData.js'
import SentinelLogo from '../SentinelLogo.jsx'
import { DashboardIcon } from './DashboardIcons.jsx'

function getInitials(name = 'Operator') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'OP'
}

function DashboardSidebar({
  activeSection,
  onSelectSection,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  profile,
  unreadAlerts,
  onSignOut,
}) {
  const { prefs, t } = usePreferences()

  const handleSelect = (id) => {
    onSelectSection(id)
    onCloseMobile()
  }

  return (
    <>
      {/* Mobile overlay backdrop */}
      {mobileOpen && (
        <div
          className="dash-sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`dash-sidebar ${collapsed ? 'dash-sidebar--collapsed' : ''} ${
          mobileOpen ? 'dash-sidebar--mobile-open' : ''
        }`.trim()}
        aria-label="Dashboard sidebar navigation"
      >
        {/* Top brand + collapse button */}
        <div className="dash-sidebar__top">
          <button
            type="button"
            className="dash-sidebar__brand"
            onClick={() => handleSelect('overview')}
            aria-label="SENTINEL Command Centre overview"
          >
            <SentinelLogo size={32} animated={false} />
            {!collapsed && <span className="dash-sidebar__wordmark">SENTINEL</span>}
          </button>

          <button
            type="button"
            className="dash-sidebar__collapse-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
            title={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
          >
            <DashboardIcon name="collapse" size={16} />
          </button>

          <button
            type="button"
            className="dash-sidebar__mobile-close"
            onClick={onCloseMobile}
            aria-label={t('nav.closeMenu')}
          >
            <DashboardIcon name="close" size={18} />
          </button>
        </div>

        {/* Section Navigation */}
        <nav className="dash-sidebar__nav">
          {DASHBOARD_SECTIONS.map((item) => {
            const isActive = activeSection === item.id
            const showBadge = item.id === 'alerts' && unreadAlerts > 0
            const label = t(`nav.${item.id}`, item.label)

            return (
              <button
                key={item.id}
                type="button"
                className={`dash-nav-item ${isActive ? 'dash-nav-item--active' : ''}`.trim()}
                onClick={() => handleSelect(item.id)}
                title={collapsed ? label : undefined}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className="dash-nav-item__icon">
                  <DashboardIcon name={item.id} size={18} />
                </span>
                {!collapsed && <span className="dash-nav-item__label">{label}</span>}
                {showBadge && (
                  <span className="dash-nav-item__badge" aria-label={`${unreadAlerts} ${t('topbar.unread')}`}>
                    {unreadAlerts}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        {/* Bottom Profile + Return to Website + Logout */}
        <div className="dash-sidebar__bottom">
          <div className="dash-profile-chip" title={profile.email}>
            <span className="dash-avatar" style={{ background: prefs.avatarColor || '#0066FF' }}>
              {getInitials(profile.name)}
            </span>
            {!collapsed && (
              <div className="dash-profile-chip__info">
                <span className="dash-profile-chip__name">{profile.name}</span>
                <span className="dash-profile-chip__email">{profile.email}</span>
              </div>
            )}
          </div>

          <Link
            to="/"
            className="dash-bottom-link"
            title={collapsed ? t('nav.returnHome') : undefined}
            onClick={onCloseMobile}
          >
            <DashboardIcon name="home" size={17} />
            {!collapsed && <span>{t('nav.returnHome')}</span>}
          </Link>

          <button
            type="button"
            className="dash-bottom-link dash-bottom-link--logout"
            onClick={onSignOut}
            title={collapsed ? t('nav.logout') : undefined}
          >
            <DashboardIcon name="logout" size={17} />
            {!collapsed && <span>{t('nav.logout')}</span>}
          </button>
        </div>
      </aside>
    </>
  )
}

export default DashboardSidebar
