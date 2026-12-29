function OverviewIcon({ id }) {
  switch (id) {
    case 'all':
      return (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
          <rect x="4" y="4" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.7" />
          <rect x="13" y="4" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.7" />
          <rect x="4" y="13" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.7" />
          <rect x="13" y="13" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.7" />
        </svg>
      )
    case 'online':
      return (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
          <path d="M8.5 12.2L10.9 14.6L15.8 9.6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'warnings':
      return (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
          <path d="M12 3.8L20.5 19H3.5L12 3.8Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M12 9.2V13.4M12 16.2H12.01" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      )
    case 'offline':
      return (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
          <path d="M8.5 12H15.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      )
    default:
      return null
  }
}

function DeviceOverview({ summary, activeStatusFilter, onSelectFilter }) {
  const cards = [
    {
      id: 'all',
      label: 'Total Devices',
      value: summary.total,
      caption: 'Show all endpoints',
      color: '#0066FF',
    },
    {
      id: 'online',
      label: 'Online Devices',
      value: summary.online,
      caption: 'Filter online',
      color: '#10B981',
    },
    {
      id: 'warnings',
      label: 'Devices with Warnings',
      value: summary.warnings,
      caption: 'Health or security alerts',
      color: '#F59E0B',
    },
    {
      id: 'offline',
      label: 'Offline Devices',
      value: summary.offline,
      caption: 'Filter offline',
      color: '#64748B',
    },
  ]

  return (
    <section className="dev-overview" aria-label="Network overview summary">
      {cards.map((card) => {
        const isActive = activeStatusFilter === card.id
        return (
          <button
            key={card.id}
            type="button"
            className={`dev-summary-card ${isActive ? 'dev-summary-card--active' : ''}`.trim()}
            style={{ '--card-color': card.color }}
            onClick={() => onSelectFilter(card.id === activeStatusFilter && card.id !== 'all' ? 'all' : card.id)}
            aria-pressed={isActive}
          >
            <div className="dev-summary-card__top">
              <span className="dev-summary-card__label">{card.label}</span>
              <span className="dev-summary-card__icon">
                <OverviewIcon id={card.id} />
              </span>
            </div>

            <div className="dev-summary-card__value-row">
              <span key={`${card.id}-${card.value}`} className="dev-summary-card__value">
                {card.value}
              </span>
              <span className="dev-summary-card__caption">{card.caption}</span>
            </div>
          </button>
        )
      })}
    </section>
  )
}

export default DeviceOverview
