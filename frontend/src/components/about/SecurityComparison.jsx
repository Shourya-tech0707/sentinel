import { useState } from 'react'
import { COMPARISON_MODES } from '../../data/aboutContent.js'
import { useScrollReveal } from '../../hooks/useScrollReveal.js'
import SentinelLogo from '../SentinelLogo.jsx'
import SentinelNotification from '../SentinelNotification.jsx'

const TONE_COLOR = {
  muted: '#64748B',
  primary: '#0066FF',
  success: '#10B981',
  warning: '#F59E0B',
  danger: '#EF4444',
}

function SecurityComparison() {
  const [mode, setMode] = useState('with')
  const [sectionRef, visible] = useScrollReveal()

  const active = COMPARISON_MODES[mode]
  const isProtected = mode === 'with'

  return (
    <section
      ref={sectionRef}
      className={`section about-section ${visible ? 'reveal--visible' : ''}`.trim()}
      aria-labelledby="comparison-heading"
    >
      <div className="section__header">
        <span className="section__eyebrow">Visibility Comparison · Simulated</span>
        <h2 id="comparison-heading" className="section__title">
          See the difference.
        </h2>
        <p className="section__subtitle">
          Compare fragmented standalone monitoring against centralized visibility and
          early anomaly alerts.
        </p>
      </div>

      {/* Segmented Toggle Control */}
      <div className="comp-toggle-wrap">
        <div className="comp-toggle" role="tablist" aria-label="Comparison mode">
          <span
            className={`comp-toggle__thumb ${
              isProtected ? 'comp-toggle__thumb--right' : ''
            }`.trim()}
            aria-hidden="true"
          />
          <button
            type="button"
            role="tab"
            aria-selected={!isProtected}
            className={`comp-toggle__btn ${!isProtected ? 'comp-toggle__btn--active' : ''}`.trim()}
            onClick={() => setMode('without')}
          >
            Without SENTINEL
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isProtected}
            className={`comp-toggle__btn ${isProtected ? 'comp-toggle__btn--active' : ''}`.trim()}
            onClick={() => setMode('with')}
          >
            With SENTINEL
          </button>
        </div>
      </div>

      {/* Comparison Stage */}
      <div className={`comp-panel comp-panel--${mode}`}>
        <div className="comp-visual">
          <svg
            className="comp-svg"
            viewBox="0 0 420 260"
            fill="none"
            role="img"
            aria-label={
              isProtected
                ? 'Centralized network connected to SENTINEL with anomaly flagged'
                : 'Disconnected devices without centralized security monitoring'
            }
          >
            {/* Connections visible only with SENTINEL */}
            {isProtected ? (
              <g strokeLinecap="round">
                <line x1="84" y1="62" x2="210" y2="130" stroke="#0066FF" strokeOpacity="0.45" strokeWidth="2.2" />
                <line x1="336" y1="62" x2="210" y2="130" stroke="#10B981" strokeOpacity="0.5" strokeWidth="2.2" />
                <line x1="84" y1="198" x2="210" y2="130" stroke="#EF4444" strokeOpacity="0.65" strokeWidth="2.4" />
                <line x1="336" y1="198" x2="210" y2="130" stroke="#F59E0B" strokeOpacity="0.72" strokeWidth="2.6" />
                <line x1="210" y1="226" x2="210" y2="130" stroke="#94A3B8" strokeOpacity="0.5" strokeWidth="1.8" strokeDasharray="5 5" />

                {/* Active pulse toward hub from Temperature Sensor */}
                <path
                  className="comp-pulse"
                  d="M 336 198 L 210 130"
                  pathLength="100"
                  stroke="#F59E0B"
                  strokeWidth="4"
                />
                <path
                  className="comp-pulse comp-pulse--red"
                  d="M 84 198 L 210 130"
                  pathLength="100"
                  stroke="#EF4444"
                  strokeWidth="3.4"
                />
              </g>
            ) : (
              <g strokeLinecap="round" strokeDasharray="4 6" strokeOpacity="0.45">
                <line x1="84" y1="62" x2="128" y2="88" stroke="#94A3B8" strokeWidth="1.6" />
                <line x1="336" y1="62" x2="292" y2="88" stroke="#94A3B8" strokeWidth="1.6" />
                <line x1="84" y1="198" x2="124" y2="174" stroke="#94A3B8" strokeWidth="1.6" />
                <line x1="336" y1="198" x2="286" y2="168" stroke="#EF4444" strokeWidth="1.8" />
                <text x="210" y="135" textAnchor="middle" fill="#64748B" fontSize="11" fontWeight="600" fontFamily="Space Grotesk, sans-serif">
                  No central monitor
                </text>
              </g>
            )}

            {/* 5 Device Nodes */}
            {[
              { x: 84, y: 62, label: 'CAM', color: isProtected ? '#0066FF' : '#94A3B8' },
              { x: 336, y: 62, label: 'LOCK', color: isProtected ? '#10B981' : '#94A3B8' },
              { x: 84, y: 198, label: 'IND', color: isProtected ? '#EF4444' : '#94A3B8' },
              { x: 336, y: 198, label: 'TEMP', color: isProtected ? '#F59E0B' : '#EF4444' },
              { x: 210, y: 226, label: 'PWR', color: isProtected ? '#64748B' : '#94A3B8' },
            ].map((node) => (
              <g key={node.label}>
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={node.label === 'TEMP' ? 22 : 18}
                  fill="#FFFFFF"
                  stroke={node.color}
                  strokeWidth="2.4"
                />
                {node.label === 'TEMP' && (
                  <circle
                    className="comp-warn-halo"
                    cx={node.x}
                    cy={node.y}
                    r="28"
                    fill="none"
                    stroke={isProtected ? '#F59E0B' : '#EF4444'}
                    strokeOpacity="0.45"
                    strokeWidth="1.6"
                  />
                )}
                <text
                  x={node.x}
                  y={node.y + 3.5}
                  textAnchor="middle"
                  fill={node.color}
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="Space Grotesk, sans-serif"
                >
                  {node.label}
                </text>
              </g>
            ))}
          </svg>

          {isProtected && (
            <div className="comp-hub-badge">
              <SentinelLogo size={48} animated />
            </div>
          )}
        </div>

        <div className="comp-copy" key={mode}>
          <h3 className="comp-copy__title">{active.headline}</h3>
          <p className="comp-copy__summary">{active.summary}</p>

          <div className="comp-metrics">
            {active.metrics.map((metric) => (
              <div key={metric.label} className="comp-metric">
                <span className="comp-metric__label">{metric.label}</span>
                <span
                  className="comp-metric__value"
                  style={{ color: TONE_COLOR[metric.tone] || TONE_COLOR.muted }}
                >
                  {metric.value}
                </span>
              </div>
            ))}
          </div>

          <ul className="comp-device-list">
            {active.devices.map((dev) => {
              const color = TONE_COLOR[dev.tone] || TONE_COLOR.muted
              return (
                <li key={dev.id} className="comp-device-row">
                  <span className="comp-device-row__name">{dev.name}</span>
                  <span
                    className="comp-device-row__status"
                    style={{ color }}
                  >
                    <span
                      className="comp-device-row__dot"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    {dev.status}
                  </span>
                </li>
              )
            })}
          </ul>

          {isProtected ? (
            <div className="comp-alert-wrap">
              <SentinelNotification
                sender="SENTINEL"
                time="now"
                title="Security alert"
                message="Unusual activity detected from your temperature sensor."
                risk="Medium"
                visible
              />
            </div>
          ) : (
            <div className="comp-blind-note">
              Temperature sensor anomaly occurred, but no unified alert was generated.
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

export default SecurityComparison
