import { Link } from 'react-router-dom'

function HeroSection({ onExploreDemo }) {
  return (
    <section className="hero" aria-labelledby="hero-heading">
      <div className="hero__inner">
        <div className="hero__badge hero__stagger hero__stagger--1">
          <span className="hero__badge-dot" aria-hidden="true" />
          <span>AI-POWERED IoT SECURITY</span>
        </div>

        <h1 id="hero-heading" className="hero__title hero__stagger hero__stagger--2">
          Your Connected World.
          <br />
          <span className="hero__title-accent">Secured.</span>
        </h1>

        <p className="hero__description hero__stagger hero__stagger--3">
          Intelligent IoT monitoring, anomaly detection and centralized security management.
        </p>

        <div className="hero__actions hero__stagger hero__stagger--4">
          <button
            type="button"
            className="btn-primary"
            onClick={onExploreDemo}
          >
            <span>Explore Demo</span>
            <svg viewBox="0 0 16 16" fill="none" width="15" height="15" aria-hidden="true">
              <path
                d="M8 3.2V12.8M8 12.8L4 8.8M8 12.8L12 8.8"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <Link to="/about" className="btn-secondary">
            <span>Learn More</span>
            <svg viewBox="0 0 16 16" fill="none" width="15" height="15" aria-hidden="true">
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

        <div className="hero__meta hero__stagger hero__stagger--5">
          <span>Monitor</span>
          <span className="hero__meta-sep" aria-hidden="true" />
          <span>Detect</span>
          <span className="hero__meta-sep" aria-hidden="true" />
          <span>Alert</span>
          <span className="hero__meta-sep" aria-hidden="true" />
          <span>Protect</span>
        </div>
      </div>
    </section>
  )
}

export default HeroSection
