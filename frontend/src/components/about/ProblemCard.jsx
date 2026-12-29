import { useRef } from 'react'

function ProblemVisual({ id }) {
  switch (id) {
    case 'unauthorized-access':
      return (
        <svg viewBox="0 0 120 72" fill="none" className="problem-svg" aria-hidden="true">
          <rect x="44" y="30" width="32" height="28" rx="6" stroke="#EF4444" strokeWidth="2" fill="#FEF2F2" />
          <path
            className="prob-shackle"
            d="M 50 30 V 21 A 10 10 0 0 1 70 21 V 30"
            stroke="#EF4444"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="60" cy="43" r="3.4" fill="#EF4444" />
          <path className="prob-probe" d="M 12 44 H 38" stroke="#EF4444" strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" />
          <circle className="prob-probe-dot" cx="16" cy="44" r="3" fill="#EF4444" />
        </svg>
      )
    case 'abnormal-behavior':
      return (
        <svg viewBox="0 0 120 72" fill="none" className="problem-svg" aria-hidden="true">
          <path
            d="M 8 44 H 32 L 40 44 L 48 16 L 58 58 L 68 12 L 77 48 L 86 38 L 112 44"
            stroke="#F59E0B"
            strokeWidth="2"
            strokeOpacity="0.28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="prob-wave"
            d="M 8 44 H 32 L 40 44 L 48 16 L 58 58 L 68 12 L 77 48 L 86 38 L 112 44"
            pathLength="100"
            stroke="#F59E0B"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
    case 'device-failures':
      return (
        <svg viewBox="0 0 120 72" fill="none" className="problem-svg" aria-hidden="true">
          <circle className="prob-power-ring" cx="60" cy="36" r="21" stroke="#64748B" strokeWidth="2" strokeDasharray="6 4" />
          <path
            d="M 49 27 A 15 15 0 1 0 71 27"
            stroke="#64748B"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <line x1="60" y1="18" x2="60" y2="34" stroke="#64748B" strokeWidth="2.5" strokeLinecap="round" />
          <path className="prob-flatline" d="M 10 56 H 40" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          <path className="prob-flatline" d="M 80 56 H 110" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    case 'lack-of-monitoring':
      return (
        <svg viewBox="0 0 120 72" fill="none" className="problem-svg" aria-hidden="true">
          <line className="prob-link" x1="28" y1="22" x2="60" y2="36" stroke="#0066FF" strokeWidth="1.6" strokeDasharray="4 4" />
          <line className="prob-link" x1="92" y1="22" x2="60" y2="36" stroke="#0066FF" strokeWidth="1.6" strokeDasharray="4 4" />
          <line className="prob-link" x1="34" y1="54" x2="60" y2="36" stroke="#0066FF" strokeWidth="1.6" strokeDasharray="4 4" />
          <line className="prob-link" x1="88" y1="54" x2="60" y2="36" stroke="#0066FF" strokeWidth="1.6" strokeDasharray="4 4" />
          <circle className="prob-node prob-node--1" cx="28" cy="22" r="6" fill="#DBEAFE" stroke="#0066FF" strokeWidth="1.8" />
          <circle className="prob-node prob-node--2" cx="92" cy="22" r="6" fill="#E0F2FE" stroke="#00A8E8" strokeWidth="1.8" />
          <circle className="prob-node prob-node--3" cx="34" cy="54" r="6" fill="#EDE9FE" stroke="#8B5CF6" strokeWidth="1.8" />
          <circle className="prob-node prob-node--4" cx="88" cy="54" r="6" fill="#DBEAFE" stroke="#0066FF" strokeWidth="1.8" />
          <circle className="prob-center-hub" cx="60" cy="36" r="8" fill="#FFFFFF" stroke="#0066FF" strokeWidth="2" />
        </svg>
      )
    default:
      return null
  }
}

function ProblemCard({ problem, index, visible }) {
  const cardRef = useRef(null)

  const handleMouseMove = (event) => {
    const node = cardRef.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    node.style.setProperty('--mx', `${event.clientX - rect.left}px`)
    node.style.setProperty('--my', `${event.clientY - rect.top}px`)
  }

  return (
    <article
      ref={cardRef}
      tabIndex={0}
      className={`problem-card problem-card--${problem.id} ${
        visible ? 'reveal--visible' : ''
      }`.trim()}
      style={{
        '--prob-color': problem.color,
        transitionDelay: `${index * 70}ms`,
      }}
      onMouseMove={handleMouseMove}
    >
      <div className="problem-card__spotlight" aria-hidden="true" />
      <div className="problem-card__visual">
        <ProblemVisual id={problem.id} />
      </div>
      <h3 className="problem-card__title">{problem.title}</h3>
      <p className="problem-card__summary">{problem.summary}</p>
      <p className="problem-card__impact">{problem.impact}</p>
    </article>
  )
}

export default ProblemCard
