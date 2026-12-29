import { useId } from 'react'
import '../animations/sentinelLogo.css'

/*
  Symmetrical 180°-rotated parallel PCB circuit tracks forming the letter "S"
  inside a 200x200 coordinate space centered at (100, 100).
*/
const TRACK_MAIN =
  'M 158 40 H 68 L 52 56 V 84 L 68 100 H 132 L 148 116 V 144 L 132 160 H 42'

const TRACK_UPPER =
  'M 146 29 H 63.4 L 41 51.4 V 88.6 L 63.4 111 H 127.4 L 137 120.6 V 139.4 L 127.4 149 H 54'

const TRACK_LOWER =
  'M 146 51 H 72.6 L 63 60.6 V 79.4 L 72.6 89 H 136.6 L 159 111.4 V 148.6 L 136.6 171 H 54'

const ACCENT_TOP = 'M 126 18 H 58.8 L 30 46.8 V 68'
const ACCENT_BOTTOM = 'M 74 182 H 141.2 L 170 153.2 V 132'

/* Circuit terminal & pass-through nodes (exact 180° symmetric pairs) */
const TERMINAL_NODES = [
  { id: 'upper-start', cx: 146, cy: 29, r: 4.2, stroke: 'var(--color-primary)', delay: 'node-d2' },
  { id: 'upper-end', cx: 54, cy: 149, r: 4.2, stroke: 'var(--color-secondary)', delay: 'node-d3' },
  { id: 'lower-start', cx: 146, cy: 51, r: 4.2, stroke: 'var(--color-accent)', delay: 'node-d2' },
  { id: 'lower-end', cx: 54, cy: 171, r: 4.2, stroke: 'var(--color-primary)', delay: 'node-d3' },
]

const FOCAL_NODES = [
  {
    id: 'main-start',
    cx: 158,
    cy: 40,
    ringStroke: 'var(--color-primary)',
    coreFill: 'var(--color-secondary)',
    delay: 'node-d1',
  },
  {
    id: 'main-end',
    cx: 42,
    cy: 160,
    ringStroke: 'var(--color-accent)',
    coreFill: 'var(--color-secondary)',
    delay: 'node-d2',
  },
]

const ACCENT_NODES = [
  { id: 'acc-top-start', cx: 126, cy: 18, r: 3.1, fill: 'var(--color-accent)', delay: 'node-d3' },
  { id: 'acc-top-end', cx: 30, cy: 68, r: 3.3, fill: 'var(--color-secondary)', delay: 'node-d4' },
  { id: 'acc-bot-start', cx: 74, cy: 182, r: 3.1, fill: 'var(--color-accent)', delay: 'node-d3' },
  { id: 'acc-bot-end', cx: 170, cy: 132, r: 3.3, fill: 'var(--color-secondary)', delay: 'node-d4' },
]

const VIA_NODES = [
  { id: 'via-top', cx: 100, cy: 40, fill: 'var(--color-primary)', delay: 'node-d2' },
  { id: 'via-bottom', cx: 100, cy: 160, fill: 'var(--color-primary)', delay: 'node-d2' },
  { id: 'via-left', cx: 41, cy: 70, fill: 'var(--color-secondary)', delay: 'node-d3' },
  { id: 'via-right', cx: 159, cy: 130, fill: 'var(--color-secondary)', delay: 'node-d3' },
]

function SentinelLogo({
  size = 196,
  animated = true,
  className = '',
  label = 'SENTINEL circuit S logo',
}) {
  // Unique IDs prevent gradient/filter collisions when multiple logos appear on a page.
  const rawId = useId()
  const idPrefix = `sentinel-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  const resolvedSize = typeof size === 'number' ? `${size}px` : size
  const stateClass = animated ? 'sentinel-logo--animated' : 'sentinel-logo--static'

  return (
    <div
      className={`sentinel-logo ${stateClass} ${className}`.trim()}
      style={{ '--logo-size': resolvedSize }}
    >
      {animated && <span className="sentinel-logo__aura" aria-hidden="true" />}

      <svg
        className="sentinel-logo__svg"
        viewBox="0 0 200 200"
        fill="none"
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient
            id={`${idPrefix}-grad-main`}
            x1="40"
            y1="30"
            x2="160"
            y2="170"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style={{ stopColor: 'var(--color-secondary)' }} />
            <stop offset="45%" style={{ stopColor: 'var(--color-primary)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--color-accent)' }} />
          </linearGradient>

          <linearGradient
            id={`${idPrefix}-grad-upper`}
            x1="36"
            y1="26"
            x2="148"
            y2="152"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style={{ stopColor: 'var(--color-primary)' }} />
            <stop offset="55%" style={{ stopColor: 'var(--color-secondary)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--color-primary)' }} />
          </linearGradient>

          <linearGradient
            id={`${idPrefix}-grad-lower`}
            x1="158"
            y1="170"
            x2="50"
            y2="46"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style={{ stopColor: 'var(--color-accent)' }} />
            <stop offset="50%" style={{ stopColor: 'var(--color-primary)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--color-secondary)' }} />
          </linearGradient>

          <linearGradient
            id={`${idPrefix}-grad-accent`}
            x1="28"
            y1="18"
            x2="172"
            y2="182"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style={{ stopColor: 'var(--color-accent)' }} />
            <stop offset="50%" style={{ stopColor: 'var(--color-primary)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--color-secondary)' }} />
          </linearGradient>

          <filter
            id={`${idPrefix}-pulse-glow`}
            x="-35%"
            y="-35%"
            width="170%"
            height="170%"
          >
            <feGaussianBlur stdDeviation="3.1" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Layer 1: Base parallel circuit tracks */}
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            className="sentinel-track sentinel-track--accent"
            d={ACCENT_TOP}
            pathLength="100"
            stroke={`url(#${idPrefix}-grad-accent)`}
            strokeWidth="2.2"
          />
          <path
            className="sentinel-track sentinel-track--accent"
            d={ACCENT_BOTTOM}
            pathLength="100"
            stroke={`url(#${idPrefix}-grad-accent)`}
            strokeWidth="2.2"
          />
          <path
            className="sentinel-track sentinel-track--upper"
            d={TRACK_UPPER}
            pathLength="100"
            stroke={`url(#${idPrefix}-grad-upper)`}
            strokeWidth="3.6"
          />
          <path
            className="sentinel-track sentinel-track--lower"
            d={TRACK_LOWER}
            pathLength="100"
            stroke={`url(#${idPrefix}-grad-lower)`}
            strokeWidth="3.6"
          />
          <path
            className="sentinel-track sentinel-track--main"
            d={TRACK_MAIN}
            pathLength="100"
            stroke={`url(#${idPrefix}-grad-main)`}
            strokeWidth="5.2"
          />
        </g>

        {/* Layer 2: Travelling glowing energy signals (hidden on static / reduced motion) */}
        {animated && (
          <g
            className="sentinel-signals"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#${idPrefix}-pulse-glow)`}
          >
            <path
              className="sentinel-signal sentinel-signal--main"
              d={TRACK_MAIN}
              pathLength="100"
              style={{ stroke: 'var(--color-secondary)' }}
              strokeWidth="5.4"
            />
            <path
              className="sentinel-signal sentinel-signal--main-core"
              d={TRACK_MAIN}
              pathLength="100"
              stroke="#FFFFFF"
              strokeWidth="2.4"
            />
            <path
              className="sentinel-signal sentinel-signal--upper"
              d={TRACK_UPPER}
              pathLength="100"
              style={{ stroke: 'var(--color-secondary)' }}
              strokeWidth="3.8"
            />
            <path
              className="sentinel-signal sentinel-signal--upper-core"
              d={TRACK_UPPER}
              pathLength="100"
              stroke="#FFFFFF"
              strokeWidth="1.6"
            />
            <path
              className="sentinel-signal sentinel-signal--lower"
              d={TRACK_LOWER}
              pathLength="100"
              style={{ stroke: 'var(--color-accent)' }}
              strokeWidth="3.8"
            />
            <path
              className="sentinel-signal sentinel-signal--lower-core"
              d={TRACK_LOWER}
              pathLength="100"
              stroke="#FFFFFF"
              strokeWidth="1.6"
            />
            <path
              className="sentinel-signal sentinel-signal--accent-top"
              d={ACCENT_TOP}
              pathLength="100"
              style={{ stroke: 'var(--color-secondary)' }}
              strokeWidth="2.8"
            />
            <path
              className="sentinel-signal sentinel-signal--accent-bottom"
              d={ACCENT_BOTTOM}
              pathLength="100"
              style={{ stroke: 'var(--color-secondary)' }}
              strokeWidth="2.8"
            />
          </g>
        )}

        {/* Layer 3: Inline pass-through via dots */}
        <g>
          {VIA_NODES.map((node) => (
            <circle
              key={node.id}
              className={`sentinel-node ${node.delay}`}
              cx={node.cx}
              cy={node.cy}
              r="2.6"
              style={{ fill: node.fill, stroke: 'var(--color-background)' }}
              strokeWidth="1.4"
            />
          ))}
        </g>

        {/* Layer 4: Outer accent terminal nodes */}
        <g>
          {ACCENT_NODES.map((node) => (
            <circle
              key={node.id}
              className={`sentinel-node ${node.delay}`}
              cx={node.cx}
              cy={node.cy}
              r={node.r}
              style={{ fill: node.fill }}
            />
          ))}
        </g>

        {/* Layer 5: Parallel lane ring terminals */}
        <g>
          {TERMINAL_NODES.map((node) => (
            <g key={node.id} className={`sentinel-node ${node.delay}`}>
              <circle
                cx={node.cx}
                cy={node.cy}
                r={node.r}
                style={{ fill: 'var(--color-background)', stroke: node.stroke }}
                strokeWidth="2.2"
              />
              <circle
                cx={node.cx}
                cy={node.cy}
                r="1.6"
                style={{ fill: 'var(--color-secondary)' }}
              />
            </g>
          ))}
        </g>

        {/* Layer 6: Primary spine focal terminals */}
        <g>
          {FOCAL_NODES.map((node) => (
            <g key={node.id} className={`sentinel-node ${node.delay}`}>
              <circle
                cx={node.cx}
                cy={node.cy}
                r="5.6"
                style={{ fill: 'var(--color-background)', stroke: node.ringStroke }}
                strokeWidth="2.5"
              />
              <circle
                className="sentinel-node-pulse"
                cx={node.cx}
                cy={node.cy}
                r="2.5"
                style={{ fill: node.coreFill }}
              />
            </g>
          ))}
        </g>

        {/* Layer 7: Central microchip core node at (100, 100) */}
        <g className="sentinel-node node-d2">
          <circle
            className="sentinel-core-halo"
            cx="100"
            cy="100"
            r="8.5"
            style={{ fill: 'var(--color-secondary)' }}
            fillOpacity="0.16"
          />
          <circle
            cx="100"
            cy="100"
            r="4.8"
            style={{ fill: 'var(--color-background)', stroke: 'var(--color-primary)' }}
            strokeWidth="2.2"
          />
          <circle cx="100" cy="100" r="2.2" style={{ fill: 'var(--color-secondary)' }} />
        </g>
      </svg>
    </div>
  )
}

export default SentinelLogo
