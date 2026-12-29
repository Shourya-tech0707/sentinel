function TechIcon({ id }) {
  switch (id) {
    case 'react':
      return (
        <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true">
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
          <ellipse cx="12" cy="12" rx="9" ry="3.8" stroke="currentColor" strokeWidth="1.5" />
          <ellipse cx="12" cy="12" rx="9" ry="3.8" stroke="currentColor" strokeWidth="1.5" transform="rotate(60 12 12)" />
          <ellipse cx="12" cy="12" rx="9" ry="3.8" stroke="currentColor" strokeWidth="1.5" transform="rotate(120 12 12)" />
        </svg>
      )
    case 'python':
      return (
        <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true">
          <path d="M9 5.5C9 4.4 10.2 3.5 12 3.5C13.8 3.5 15 4.4 15 5.5V9.5C15 10.9 13.9 12 12.5 12H8.5C7.1 12 6 13.1 6 14.5V16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M15 18.5C15 19.6 13.8 20.5 12 20.5C10.2 20.5 9 19.6 9 18.5V14.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="10.8" cy="6.2" r="0.9" fill="currentColor" />
          <circle cx="13.2" cy="17.8" r="0.9" fill="currentColor" />
        </svg>
      )
    case 'fastapi':
      return (
        <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
          <path d="M13 6.8L8.8 13H12L11 17.2L15.2 11H12L13 6.8Z" fill="currentColor" />
        </svg>
      )
    case 'mqtt':
      return (
        <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true">
          <circle cx="6.5" cy="17.5" r="2" fill="currentColor" />
          <path d="M6.5 12.2A5.3 5.3 0 0 1 11.8 17.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M6.5 7.4A10.1 10.1 0 0 1 16.6 17.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )
    case 'scikit-learn':
      return (
        <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true">
          <path d="M4.5 17.5L9 13L13 15.2L19.5 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="9" cy="13" r="1.8" fill="currentColor" />
          <circle cx="13" cy="15.2" r="1.8" fill="currentColor" />
          <circle cx="19.5" cy="7" r="2" fill="currentColor" />
        </svg>
      )
    case 'sqlite':
      return (
        <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true">
          <ellipse cx="12" cy="6.8" rx="7" ry="2.8" stroke="currentColor" strokeWidth="1.7" />
          <path d="M5 6.8V12C5 13.5 8.1 14.8 12 14.8C15.9 14.8 19 13.5 19 12V6.8" stroke="currentColor" strokeWidth="1.7" />
          <path d="M5 12V17.2C5 18.7 8.1 20 12 20C15.9 20 19 18.7 19 17.2V12" stroke="currentColor" strokeWidth="1.7" />
        </svg>
      )
    default:
      return null
  }
}

function TechnologyCard({ tech, index, visible }) {
  const isImplemented = tech.status === 'Implemented'

  return (
    <article
      className={`tech-card ${visible ? 'reveal--visible' : ''}`.trim()}
      style={{
        '--tech-color': tech.color,
        transitionDelay: `${index * 65}ms`,
      }}
    >
      <div className="tech-card__top">
        <span className="tech-card__icon">
          <TechIcon id={tech.id} />
        </span>
        <span
          className={`tech-badge ${
            isImplemented ? 'tech-badge--implemented' : 'tech-badge--planned'
          }`.trim()}
        >
          {tech.status}
        </span>
      </div>

      <h3 className="tech-card__name">{tech.name}</h3>
      <span className="tech-card__role">{tech.role}</span>
      <p className="tech-card__desc">{tech.description}</p>
    </article>
  )
}

export default TechnologyCard
