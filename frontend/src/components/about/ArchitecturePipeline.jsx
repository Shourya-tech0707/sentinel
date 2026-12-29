import { useCallback, useEffect, useRef, useState } from 'react'
import { PIPELINE_STAGES } from '../../data/aboutContent.js'
import { useScrollReveal } from '../../hooks/useScrollReveal.js'
import SentinelNotification from '../SentinelNotification.jsx'

function ArchitecturePipeline() {
  const [selectedIndex, setSelectedIndex] = useState(3) // Highlight AI Anomaly Detection initially
  const [isSimulating, setIsSimulating] = useState(false)
  const [simStep, setSimStep] = useState(-1)
  const [showNotif, setShowNotif] = useState(false)
  const [sectionRef, visible] = useScrollReveal()
  const timersRef = useRef([])

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  const handleRunSimulation = useCallback(() => {
    clearTimers()
    setIsSimulating(true)
    setShowNotif(false)
    setSelectedIndex(0)
    setSimStep(0)

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setSelectedIndex(5)
      setSimStep(PIPELINE_STAGES.length - 1)
      setShowNotif(true)
      setIsSimulating(false)
      return
    }

    const stepMs = 760
    PIPELINE_STAGES.forEach((_, idx) => {
      if (idx === 0) return
      const timerId = window.setTimeout(() => {
        setSelectedIndex(idx)
        setSimStep(idx)
        if (idx === 5) {
          setShowNotif(true)
        }
        if (idx === PIPELINE_STAGES.length - 1) {
          setIsSimulating(false)
        }
      }, idx * stepMs)
      timersRef.current.push(timerId)
    })
  }, [clearTimers])

  const handleSelectStage = (index) => {
    clearTimers()
    setIsSimulating(false)
    setSelectedIndex(index)
    setSimStep(index)
    if (index >= 5) {
      setShowNotif(true)
    }
  }

  const stage = PIPELINE_STAGES[selectedIndex] || PIPELINE_STAGES[0]

  return (
    <section
      ref={sectionRef}
      className={`section about-section ${visible ? 'reveal--visible' : ''}`.trim()}
      aria-labelledby="pipeline-heading"
    >
      <div className="section__header">
        <span className="section__eyebrow">Proposed System Architecture · Simulation</span>
        <h2 id="pipeline-heading" className="section__title">
          Interactive Data Pipeline
        </h2>
        <p className="section__subtitle">
          Click any stage to explore the proposed architecture, or run a simulated
          temperature sensor anomaly through all seven stages.
        </p>
      </div>

      {/* Simulation toolbar */}
      <div className="pipeline-toolbar">
        <button
          type="button"
          className="btn-primary pipeline-sim-btn"
          onClick={handleRunSimulation}
          disabled={isSimulating}
        >
          <svg viewBox="0 0 18 18" fill="none" width="15" height="15" aria-hidden="true">
            <path d="M5 3.6L14 9L5 14.4V3.6Z" fill="currentColor" />
          </svg>
          <span>{isSimulating ? 'Running Simulation...' : 'Run Simulation'}</span>
        </button>

        <span className="pipeline-disclaimer">
          Simulated walkthrough of the proposed architecture — not live AI processing
        </span>
      </div>

      {/* 7-Stage Pipeline */}
      <div className="pipeline-track" role="tablist" aria-label="Seven-stage SENTINEL pipeline">
        {PIPELINE_STAGES.map((item, idx) => {
          const isSelected = idx === selectedIndex
          const isVisited = simStep >= 0 && idx < simStep

          return (
            <div key={item.id} className="pipeline-item">
              <button
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`pipeline-node ${isSelected ? 'pipeline-node--active' : ''} ${
                  isVisited ? 'pipeline-node--visited' : ''
                }`.trim()}
                style={{ '--stage-color': item.color }}
                onClick={() => handleSelectStage(idx)}
              >
                <span className="pipeline-node__step">{item.step}</span>
                <span className="pipeline-node__title">{item.shortTitle}</span>
                <span className="pipeline-node__sub">{item.subtitle}</span>
              </button>

              {idx < PIPELINE_STAGES.length - 1 && (
                <span
                  className={`pipeline-connector ${
                    simStep > idx ? 'pipeline-connector--active' : ''
                  }`.trim()}
                  aria-hidden="true"
                >
                  <span className="pipeline-connector__packet" />
                </span>
              )}
            </div>
          )
        })}
      </div>

      {/* Active Stage Detail Card + Simulated Notification */}
      <div className="pipeline-detail-grid">
        <article
          key={stage.id}
          className="pipeline-detail"
          role="tabpanel"
          style={{ '--stage-color': stage.color }}
          aria-live="polite"
        >
          <div className="pipeline-detail__top">
            <span className="pipeline-detail__badge">Stage {stage.step}</span>
            <span className="pipeline-detail__tech">{stage.proposedTech}</span>
          </div>

          <h3 className="pipeline-detail__title">{stage.title}</h3>

          {simStep === selectedIndex && (
            <p className="pipeline-detail__sim-log">
              <span className="pipeline-detail__sim-dot" aria-hidden="true" />
              {stage.simulationNote}
            </p>
          )}

          <div className="pipeline-detail__rows">
            <div className="pipeline-detail__box">
              <span className="pipeline-detail__label">What it does</span>
              <p className="pipeline-detail__text">{stage.whatItDoes}</p>
            </div>
            <div className="pipeline-detail__box">
              <span className="pipeline-detail__label">Why it is important</span>
              <p className="pipeline-detail__text">{stage.whyImportant}</p>
            </div>
            <div className="pipeline-detail__box pipeline-detail__box--full">
              <span className="pipeline-detail__label">Example of operation</span>
              <p className="pipeline-detail__text">{stage.example}</p>
            </div>
          </div>
        </article>

        <div className="pipeline-notif-slot">
          <span className="pipeline-notif-label">
            Simulated Notification Output
          </span>
          {showNotif ? (
            <SentinelNotification
              sender="SENTINEL"
              time="now"
              title="Security alert"
              message="Unusual activity detected from your temperature sensor."
              risk="Medium"
              visible={showNotif}
            />
          ) : (
            <div className="pipeline-notif-empty">
              <p>
                Click <strong>Run Simulation</strong> (or select Stage 06) to preview the
                simulated notification triggered by TMP-07.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

export default ArchitecturePipeline
