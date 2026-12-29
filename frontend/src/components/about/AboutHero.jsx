import { useEffect, useRef } from 'react'
import { DeviceArtwork } from '../IoTDevice.jsx'
import SentinelLogo from '../SentinelLogo.jsx'

function AboutHero() {
  const visualRef = useRef(null)

  // Subtle GPU-friendly mouse parallax on desktop
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return undefined

    const handleMove = (event) => {
      if (event.pointerType === 'touch' || !visualRef.current) return
      const nx = (event.clientX / window.innerWidth - 0.5) * 2
      const ny = (event.clientY / window.innerHeight - 0.5) * 2
      visualRef.current.style.setProperty('--hx', `${(nx * 8).toFixed(1)}px`)
      visualRef.current.style.setProperty('--hy', `${(ny * 6).toFixed(1)}px`)
    }

    const handleLeave = () => {
      if (!visualRef.current) return
      visualRef.current.style.setProperty('--hx', '0px')
      visualRef.current.style.setProperty('--hy', '0px')
    }

    window.addEventListener('pointermove', handleMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', handleLeave)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      document.documentElement.removeEventListener('pointerleave', handleLeave)
    }
  }, [])

  return (
    <section className="about-hero" aria-labelledby="about-hero-heading">
      <div className="about-hero__copy">
        <span className="section__eyebrow about-stagger about-stagger--1">
          About SENTINEL · CODEFORT 2027
        </span>
        <h1 id="about-hero-heading" className="about-hero__title about-stagger about-stagger--2">
          Intelligence. Connectivity.{' '}
          <span className="about-hero__accent">Security.</span>
        </h1>
        <p className="about-hero__desc about-stagger about-stagger--3">
          SENTINEL is an AI-powered IoT security monitoring platform designed to improve
          visibility, identify suspicious behaviour and support intelligent security
          management.
        </p>
      </div>

      {/* Isometric Connected Ecosystem Illustration */}
      <div className="about-hero__visual-wrap about-stagger about-stagger--4">
        <div ref={visualRef} className="about-hero__visual">
          <svg
            className="about-eco-svg"
            viewBox="0 0 640 430"
            fill="none"
            role="img"
            aria-label="Isometric ecosystem of connected smart home, industrial facility, and IoT devices communicating with SENTINEL"
          >
            <defs>
              <pattern id="aboutIsoGrid" width="44" height="25" patternUnits="userSpaceOnUse">
                <path
                  d="M 22 0 L 44 12.5 L 22 25 L 0 12.5 Z"
                  fill="none"
                  stroke="#0066FF"
                  strokeOpacity="0.12"
                  strokeWidth="0.7"
                />
              </pattern>
              <linearGradient id="aboutHubTop" x1="220" y1="150" x2="420" y2="270" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="60%" stopColor="#E0F2FE" />
                <stop offset="100%" stopColor="#DBEAFE" />
              </linearGradient>
              <linearGradient id="aboutLineBlue" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#0066FF" />
                <stop offset="100%" stopColor="#00D4FF" />
              </linearGradient>
            </defs>

            {/* Subtle diamond floor */}
            <rect width="640" height="430" fill="url(#aboutIsoGrid)" opacity="0.7" />

            {/* Connection links from Smart Home, Industry & IoT nodes -> SENTINEL */}
            <g strokeLinecap="round" strokeLinejoin="round">
              {/* Smart Home -> Hub */}
              <path
                d="M 150 116 L 208 116 L 280 188"
                stroke="#0066FF"
                strokeOpacity="0.26"
                strokeWidth="5"
              />
              <path
                className="about-eco-pulse"
                d="M 150 116 L 208 116 L 280 188"
                pathLength="100"
                stroke="#00D4FF"
                strokeWidth="2.8"
              />

              {/* Industrial Facility -> Hub */}
              <path
                d="M 492 116 L 432 116 L 360 188"
                stroke="#8B5CF6"
                strokeOpacity="0.26"
                strokeWidth="5"
              />
              <path
                className="about-eco-pulse about-eco-pulse--delay1"
                d="M 492 116 L 432 116 L 360 188"
                pathLength="100"
                stroke="#8B5CF6"
                strokeWidth="2.8"
              />

              {/* Bottom-left camera -> Hub */}
              <path
                d="M 134 304 L 222 304 L 274 252"
                stroke="#0066FF"
                strokeOpacity="0.22"
                strokeWidth="4"
              />
              <path
                className="about-eco-pulse about-eco-pulse--delay2"
                d="M 134 304 L 222 304 L 274 252"
                pathLength="100"
                stroke="#0066FF"
                strokeWidth="2.4"
              />

              {/* Bottom-right temp sensor -> Hub */}
              <path
                d="M 508 304 L 418 304 L 366 252"
                stroke="#F59E0B"
                strokeOpacity="0.24"
                strokeWidth="4"
              />
              <path
                className="about-eco-pulse about-eco-pulse--warn"
                d="M 508 304 L 418 304 L 366 252"
                pathLength="100"
                stroke="#F59E0B"
                strokeWidth="2.6"
              />
            </g>

            {/* Isometric Smart Home Node (top-left) */}
            <g transform="translate(54, 42)">
              <g className="about-eco-float-a">
                <ellipse cx="70" cy="112" rx="54" ry="18" fill="#0066FF" fillOpacity="0.1" />
                <path d="M 18 92 L 70 118 L 122 92 L 122 100 L 70 126 L 18 100 Z" fill="#2563EB" fillOpacity="0.82" />
                <path d="M 70 66 L 122 92 L 70 118 L 18 92 Z" fill="#FFFFFF" stroke="#0066FF" strokeOpacity="0.35" strokeWidth="1.2" />
                {/* House isometric body */}
                <path d="M 40 58 L 70 73 L 70 100 L 40 85 Z" fill="#DBEAFE" stroke="#2563EB" strokeWidth="1" />
                <path d="M 70 73 L 100 58 L 100 85 L 70 100 Z" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1" />
                {/* Roof */}
                <path d="M 35 58 L 70 30 L 105 58 L 70 74 Z" fill="#0066FF" stroke="#1D4ED8" strokeWidth="1" />
                <path d="M 70 30 L 105 58 L 70 74 Z" fill="#60A5FA" />
                {/* Windows & door */}
                <path d="M 49 69 L 58 73.5 L 58 83 L 49 78.5 Z" fill="#00D4FF" fillOpacity="0.65" />
                <path d="M 80 78 L 89 73.5 L 89 90.5 L 80 95 Z" fill="#2563EB" />
                <text x="70" y="142" textAnchor="middle" fill="#0F172A" fontSize="11.5" fontWeight="700" fontFamily="Space Grotesk, sans-serif">
                  Smart Home
                </text>
              </g>
            </g>

            {/* Isometric Industrial Facility Node (top-right) */}
            <g transform="translate(446, 42)">
              <g className="about-eco-float-b">
                <ellipse cx="70" cy="112" rx="54" ry="18" fill="#8B5CF6" fillOpacity="0.11" />
                <path d="M 18 92 L 70 118 L 122 92 L 122 100 L 70 126 L 18 100 Z" fill="#6D28D9" fillOpacity="0.8" />
                <path d="M 70 66 L 122 92 L 70 118 L 18 92 Z" fill="#FFFFFF" stroke="#8B5CF6" strokeOpacity="0.38" strokeWidth="1.2" />
                {/* Factory hall */}
                <path d="M 36 60 L 74 78 L 74 102 L 36 84 Z" fill="#EDE9FE" stroke="#7C3AED" strokeWidth="1" />
                <path d="M 74 78 L 104 63 L 104 87 L 74 102 Z" fill="#8B5CF6" fillOpacity="0.86" />
                <path d="M 36 60 L 66 45 L 104 63 L 74 78 Z" fill="#C4B5FD" stroke="#7C3AED" strokeWidth="1" />
                {/* Twin sensor stacks */}
                <rect x="46" y="34" width="9" height="22" rx="2" fill="#0066FF" />
                <rect x="61" y="26" width="9" height="28" rx="2" fill="#00D4FF" />
                <text x="70" y="142" textAnchor="middle" fill="#0F172A" fontSize="11.5" fontWeight="700" fontFamily="Space Grotesk, sans-serif">
                  Industrial Site
                </text>
              </g>
            </g>

            {/* Reused Isometric Smart Camera (bottom-left) */}
            <g transform="translate(52, 236) scale(0.95)">
              <g className="about-eco-float-b">
                <DeviceArtwork deviceId="smart-camera" accent="#0066FF" />
                <text x="66" y="130" textAnchor="middle" fill="#0F172A" fontSize="11.5" fontWeight="700" fontFamily="Space Grotesk, sans-serif">
                  Smart Camera
                </text>
              </g>
            </g>

            {/* Reused Isometric Temperature Sensor (bottom-right) */}
            <g transform="translate(462, 236) scale(0.95)">
              <g className="about-eco-float-a">
                <DeviceArtwork deviceId="temperature-sensor" accent="#F59E0B" />
                <text x="66" y="130" textAnchor="middle" fill="#0F172A" fontSize="11.5" fontWeight="700" fontFamily="Space Grotesk, sans-serif">
                  Temp Sensor
                </text>
              </g>
            </g>

            {/* Central SENTINEL Isometric Platform */}
            <g transform="translate(216, 152)">
              <ellipse cx="104" cy="112" rx="92" ry="30" fill="#0066FF" fillOpacity="0.14" />
              <path d="M 14 70 L 104 116 L 194 70 L 194 86 L 104 132 L 14 86 Z" fill="#1D4ED8" />
              <path d="M 104 116 L 194 70 L 194 86 L 104 132 Z" fill="#00A8FF" fillOpacity="0.88" />
              <path
                d="M 104 24 L 194 70 L 104 116 L 14 70 Z"
                fill="url(#aboutHubTop)"
                stroke="url(#aboutLineBlue)"
                strokeWidth="1.8"
              />
              <path
                d="M 104 38 L 166 70 L 104 102 L 42 70 Z"
                fill="#F0F7FF"
                fillOpacity="0.8"
                stroke="#0066FF"
                strokeOpacity="0.28"
                strokeDasharray="5 4"
              />
            </g>
          </svg>

          {/* Existing animated circuit SENTINEL logo floating over the center hub */}
          <div className="about-hero__hub-logo">
            <SentinelLogo size={86} animated />
          </div>
          <span className="about-hero__hub-label">SENTINEL Core</span>
        </div>
      </div>
    </section>
  )
}

export default AboutHero
