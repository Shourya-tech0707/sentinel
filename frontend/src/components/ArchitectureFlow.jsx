import { useState } from 'react'
import { ARCHITECTURE_STAGES } from '../data/landingContent.js'
import { useScrollReveal } from '../hooks/useScrollReveal.js'

function ArchitectureFlow() {
  const [selectedId, setSelectedId] = useState(ARCHITECTURE_STAGES[3].id)
  const [sectionRef, visible] = useScrollReveal()

  const selectedStage =
    ARCHITECTURE_STAGES.find((stage) => stage.id === selectedId) || ARCHITECTURE_STAGES[0]

  return (
    <section
      ref={sectionRef}
      className={`section arch-section ${visible ? 'reveal--visible' : ''}`.trim()}
      aria-labelledby="arch-heading"
    >
      <div className="section__header">
        <span className="section__eyebrow">Proposed System Architecture</span>
        <h2 id="arch-heading" className="section__title">
          How SENTINEL Works
        </h2>
        <p className="section__subtitle">
          A planned six-stage pipeline turning raw IoT telemetry into clear, actionable security
          insights. Click any stage to learn more.
        </p>
      </div>

      <div className="arch-flow" role="tablist" aria-label="Proposed SENTINEL architecture stages">
        {ARCHITECTURE_STAGES.map((stage, index) => {
          const isActive = stage.id === selectedId
          return (
            <div key={stage.id} className="arch-flow__item">
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`arch-stage ${isActive ? 'arch-stage--active' : ''}`.trim()}
                onClick={() => setSelectedId(stage.id)}
              >
                <span className="arch-stage__step">0{index + 1}</span>
                <span className="arch-stage__title">{stage.title}</span>
                <span className="arch-stage__sub">{stage.shortLabel}</span>
              </button>

              {index < ARCHITECTURE_STAGES.length - 1 && (
                <span className="arch-connector" aria-hidden="true">
                  <span className="arch-connector__pulse" />
                </span>
              )}
            </div>
          )
        })}
      </div>

      <div className="arch-detail" role="tabpanel" aria-live="polite">
        <div className="arch-detail__meta">
          <span className="arch-detail__badge">
            Stage 0{ARCHITECTURE_STAGES.findIndex((s) => s.id === selectedStage.id) + 1}
          </span>
          <span className="arch-detail__note">Conceptual Architecture</span>
        </div>
        <h3 className="arch-detail__title">{selectedStage.title}</h3>
        <p className="arch-detail__text">{selectedStage.summary}</p>
      </div>
    </section>
  )
}

export default ArchitectureFlow
