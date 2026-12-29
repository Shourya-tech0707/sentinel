import { useRef } from 'react'

function CapabilityIcon({ id }) {
  switch (id) {
    case 'monitor':
      return (
        <svg viewBox="0 0 28 28" fill="none" width="24" height="24" aria-hidden="true">
          <circle cx="14" cy="14" r="9.5" stroke="currentColor" strokeWidth="1.8" strokeOpacity="0.4" />
          <path
            d="M4.5 14H8.5L11 9L15 19L18 12.5L20 14H23.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
    case 'detect':
      return (
        <svg viewBox="0 0 28 28" fill="none" width="24" height="24" aria-hidden="true">
          <circle cx="12.5" cy="12.5" r="7" stroke="currentColor" strokeWidth="1.9" />
          <path d="M17.8 17.8L23 23" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="12.5" cy="12.5" r="2.2" fill="currentColor" />
        </svg>
      )
    case 'alert':
      return (
        <svg viewBox="0 0 28 28" fill="none" width="24" height="24" aria-hidden="true">
          <path
            d="M14 4.5C10.1 4.5 7 7.6 7 11.5V16.2L5 19.2H23L21 16.2V11.5C21 7.6 17.9 4.5 14 4.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M11.6 22C12.2 23 13 23.5 14 23.5C15 23.5 15.8 23 16.4 22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )
    case 'protect':
      return (
        <svg viewBox="0 0 28 28" fill="none" width="24" height="24" aria-hidden="true">
          <path
            d="M14 4L5.5 7.5V13.8C5.5 19.2 9.1 23.6 14 25C18.9 23.6 22.5 19.2 22.5 13.8V7.5L14 4Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M10.5 14L13 16.5L17.8 11.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
    default:
      return null
  }
}

function CapabilityCard({ capability, index, visible }) {
  const cardRef = useRef(null)

  const handleMouseMove = (event) => {
    const node = cardRef.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    node.style.setProperty('--mx', `${x}px`)
    node.style.setProperty('--my', `${y}px`)
  }

  return (
    <article
      ref={cardRef}
      className={`cap-card ${visible ? 'reveal--visible' : ''}`.trim()}
      style={{
        '--cap-color': capability.color,
        transitionDelay: `${index * 80}ms`,
      }}
      onMouseMove={handleMouseMove}
    >
      <div className="cap-card__spotlight" aria-hidden="true" />
      <div className="cap-card__icon">
        <CapabilityIcon id={capability.id} />
      </div>
      <h3 className="cap-card__title">{capability.title}</h3>
      <p className="cap-card__desc">{capability.description}</p>
      <p className="cap-card__detail">{capability.detail}</p>
    </article>
  )
}

export default CapabilityCard
