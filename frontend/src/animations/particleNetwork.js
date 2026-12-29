/*
  Pure HTML Canvas particle network engine for SENTINEL.
  Kept outside React so animation frames never trigger React re-renders.
*/

/* ========================================================================== */
/* Tweakable configuration object                                             */
/* Adjust any value below and save to customize the background behavior.      */
/* ========================================================================== */
export const PARTICLE_NETWORK_CONFIG = {
  // Particle density (lower areaPerParticle = more particles)
  areaPerParticle: 15000, // ~40% denser than previous 21000
  minParticles: 30,       // Minimum on small phone screens
  maxParticles: 100,      // Cap for smooth performance on ordinary laptops
  maxMobileParticles: 48, // Cap on narrow mobile viewports (< 640px)

  // Particle appearance
  radiusMin: 2.0,         // Pixels
  radiusMax: 3.5,         // Pixels
  opacityMin: 0.6,        // Core dot minimum alpha
  opacityMax: 0.9,        // Core dot maximum alpha
  haloRadiusScale: 2.35,  // Subtle glow halo size relative to particle radius
  haloOpacityScale: 0.19, // Subtle glow halo opacity relative to core alpha

  // Weighted color palette (electric blue, cyan, occasional soft violet)
  colors: [
    { r: 0, g: 102, b: 255 },  // Electric Blue (#0066FF)
    { r: 0, g: 102, b: 255 },  // Electric Blue (#0066FF)
    { r: 0, g: 102, b: 255 },  // Electric Blue (#0066FF)
    { r: 0, g: 212, b: 255 },  // Cyan (#00D4FF)
    { r: 0, g: 212, b: 255 },  // Cyan (#00D4FF)
    { r: 139, g: 92, b: 246 }, // Soft Violet (#8B5CF6) - occasional accent
  ],

  // Natural movement speed (px per second — 1.5x faster than previous 10–24)
  speedMin: 15,
  speedMax: 36,
  maxSpeed: 72,           // Hard velocity cap to prevent uncontrolled acceleration
  driftRelaxRate: 1.9,    // How quickly particles return to natural drift speed

  // Particle-to-particle connections
  linkDistanceDesktop: 156, // Pixels (within 130–160 range)
  linkDistanceTablet: 140,  // Pixels (< 1024px)
  linkDistanceMobile: 118,  // Pixels (< 640px)
  linkBaseAlpha: 0.42,      // Base line visibility on the light background
  linkCursorBoost: 0.28,    // Extra brightness added to links near the cursor
  linkCurveExponent: 1.35,  // Lower = clearer mid-range lines, smooth fade to 0
  linkWidth: 1.15,          // Normal connection line thickness (px)
  linkWidthNearCursor: 1.35,// Slightly crisper thickness inside cursor zone (px)

  // Cursor interaction
  cursorRadiusDesktop: 200, // Attraction & network highlight radius (px)
  cursorRadiusMobile: 145,  // Smaller radius for compact viewports
  cursorFollowEase: 16,     // 2x faster smoothing (was 8)
  cursorAttractStrength: 88,// ~2x stronger pull toward cursor (was 42)
  cursorIdleDelay: 0.45,    // Seconds after cursor stops before gently releasing
  cursorFadeOutRate: 2.2,   // How smoothly cursor glow & pull fade when idle
  cursorFadeInRate: 10,     // How quickly cursor glow & pull activate on move
  cursorLineAlpha: 0.52,    // Peak opacity of lines from cursor to particles
  cursorLineWidth: 1.25,    // Thickness of cursor-to-particle lines (px)
  cursorGlowRadius: 150,    // Subtle blue radial glow radius around cursor (px)
  cursorGlowAlpha: 0.14,    // Peak opacity of the subtle cursor glow

  // Edge wrapping & timing safety
  edgeWrapMargin: 28,
  maxDeltaSeconds: 0.05,    // Prevents jumps after tab switches or sleep
  maxDevicePixelRatio: 2,   // Keeps rendering crisp without overloading GPUs
}

const INTENSITY_CONFIG = {
  subtle: { densityFactor: 0.72, particleAlpha: 0.72, linkAlpha: 0.68 },
  normal: { densityFactor: 1, particleAlpha: 1, linkAlpha: 1 },
  vivid: { densityFactor: 1.16, particleAlpha: 1.08, linkAlpha: 1.16 },
}

function getParticleCount(width, height, densityFactor) {
  const cfg = PARTICLE_NETWORK_CONFIG
  const area = width * height
  const base = Math.round((area / cfg.areaPerParticle) * densityFactor)
  const cap = width < 640 ? cfg.maxMobileParticles : cfg.maxParticles
  return Math.max(cfg.minParticles, Math.min(base, cap))
}

function createParticle(width, height) {
  const cfg = PARTICLE_NETWORK_CONFIG
  const color = cfg.colors[Math.floor(Math.random() * cfg.colors.length)]
  const speed = cfg.speedMin + Math.random() * (cfg.speedMax - cfg.speedMin)
  const angle = Math.random() * Math.PI * 2
  const baseVx = Math.cos(angle) * speed
  const baseVy = Math.sin(angle) * speed

  return {
    x: Math.random() * width,
    y: Math.random() * height,
    vx: baseVx,
    vy: baseVy,
    baseVx,
    baseVy,
    radius: cfg.radiusMin + Math.random() * (cfg.radiusMax - cfg.radiusMin),
    alpha: cfg.opacityMin + Math.random() * (cfg.opacityMax - cfg.opacityMin),
    color,
    phase: Math.random() * Math.PI * 2,
  }
}

export function startParticleNetwork(canvas, options = {}) {
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return () => {}
  }

  const cfg = PARTICLE_NETWORK_CONFIG
  const intensity = INTENSITY_CONFIG[options.intensity] || INTENSITY_CONFIG.normal
  const onVisibilityChange = options.onVisibilityChange || (() => {})
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')

  let width = 0
  let height = 0
  let dpr = 1
  let particles = []
  let animationFrameId = null
  let lastTime = 0
  let isPaused = document.hidden
  let isReducedMotion = reducedMotionQuery.matches
  let isDestroyed = false

  // Smoothed cursor state; `activity` ramps down gently when the cursor stops
  const pointer = {
    inside: false,
    targetX: 0,
    targetY: 0,
    x: 0,
    y: 0,
    lastMoveTime: 0,
    activity: 0,
  }

  const getLinkDistance = () => {
    if (width < 640) return cfg.linkDistanceMobile
    if (width < 1024) return cfg.linkDistanceTablet
    return cfg.linkDistanceDesktop
  }

  const getCursorRadius = () => (width < 640 ? cfg.cursorRadiusMobile : cfg.cursorRadiusDesktop)

  function resize() {
    width = window.innerWidth
    height = window.innerHeight
    dpr = Math.min(window.devicePixelRatio || 1, cfg.maxDevicePixelRatio)

    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const targetCount = getParticleCount(width, height, intensity.densityFactor)
    if (particles.length === 0) {
      particles = Array.from({ length: targetCount }, () => createParticle(width, height))
    } else if (particles.length < targetCount) {
      const toAdd = targetCount - particles.length
      for (let i = 0; i < toAdd; i += 1) {
        particles.push(createParticle(width, height))
      }
    } else if (particles.length > targetCount) {
      particles.length = targetCount
    }

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i]
      if (p.x > width) p.x = width * Math.random()
      if (p.y > height) p.y = height * Math.random()
    }
  }

  function clearCanvas() {
    ctx.clearRect(0, 0, width, height)
  }

  function drawFrame(timestamp) {
    if (isDestroyed || isPaused || isReducedMotion) {
      animationFrameId = null
      return
    }

    if (!lastTime) lastTime = timestamp
    const dt = Math.min((timestamp - lastTime) / 1000, cfg.maxDeltaSeconds)
    lastTime = timestamp

    const nowSec = performance.now() * 0.001

    // Smoothly track cursor movement and fade out gently when cursor stops
    const isRecentlyMoving =
      pointer.inside && nowSec - pointer.lastMoveTime <= cfg.cursorIdleDelay
    const targetActivity = isRecentlyMoving ? 1 : 0
    const activityRate = targetActivity > pointer.activity ? cfg.cursorFadeInRate : cfg.cursorFadeOutRate
    pointer.activity += (targetActivity - pointer.activity) * (1 - Math.exp(-activityRate * dt))
    if (pointer.activity < 0.01) pointer.activity = 0

    if (pointer.inside) {
      const ease = 1 - Math.exp(-cfg.cursorFollowEase * dt)
      pointer.x += (pointer.targetX - pointer.x) * ease
      pointer.y += (pointer.targetY - pointer.y) * ease
    }

    clearCanvas()

    const maxDist = getLinkDistance()
    const maxDistSq = maxDist * maxDist
    const attractRadius = getCursorRadius()
    const attractRadiusSq = attractRadius * attractRadius
    const cursorActive = pointer.activity > 0.01

    // 1. Subtle blue glow around the active cursor area
    if (cursorActive) {
      const glowRadius = cfg.cursorGlowRadius
      const glowAlpha = cfg.cursorGlowAlpha * pointer.activity
      const gradient = ctx.createRadialGradient(
        pointer.x,
        pointer.y,
        0,
        pointer.x,
        pointer.y,
        glowRadius,
      )
      gradient.addColorStop(0, `rgba(0, 140, 255, ${glowAlpha.toFixed(3)})`)
      gradient.addColorStop(0.45, `rgba(0, 212, 255, ${(glowAlpha * 0.45).toFixed(3)})`)
      gradient.addColorStop(1, 'rgba(0, 102, 255, 0)')

      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.arc(pointer.x, pointer.y, glowRadius, 0, Math.PI * 2)
      ctx.fill()
    }

    // 2. Update particle positions & store cursor proximity for line highlighting
    const proximity = new Float32Array(particles.length)
    const relaxFactor = 1 - Math.exp(-cfg.driftRelaxRate * dt)

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i]

      // Gently return velocity toward natural drift
      p.vx += (p.baseVx - p.vx) * relaxFactor
      p.vy += (p.baseVy - p.vy) * relaxFactor

      if (cursorActive) {
        const dx = pointer.x - p.x
        const dy = pointer.y - p.y
        const distSq = dx * dx + dy * dy

        if (distSq < attractRadiusSq) {
          const dist = Math.sqrt(distSq)
          const factor = 1 - dist / attractRadius
          proximity[i] = factor * pointer.activity

          if (dist > 14) {
            const pull = factor * cfg.cursorAttractStrength * pointer.activity * dt
            p.vx += (dx / dist) * pull
            p.vy += (dy / dist) * pull
          }
        }
      }

      // Limit maximum speed so attraction stays smooth and controlled
      const speedSq = p.vx * p.vx + p.vy * p.vy
      if (speedSq > cfg.maxSpeed * cfg.maxSpeed) {
        const scale = cfg.maxSpeed / Math.sqrt(speedSq)
        p.vx *= scale
        p.vy *= scale
      }

      p.x += p.vx * dt
      p.y += p.vy * dt

      // Wrap smoothly past screen edges
      const margin = cfg.edgeWrapMargin
      if (p.x < -margin) p.x = width + margin
      else if (p.x > width + margin) p.x = -margin
      if (p.y < -margin) p.y = height + margin
      else if (p.y > height + margin) p.y = -margin
    }

    // 3. Draw dynamic particle-to-particle connections (brighter near the cursor)
    for (let i = 0; i < particles.length; i += 1) {
      const a = particles[i]
      for (let j = i + 1; j < particles.length; j += 1) {
        const b = particles[j]
        const dx = a.x - b.x
        const dy = a.y - b.y
        const distSq = dx * dx + dy * dy

        if (distSq < maxDistSq) {
          const dist = Math.sqrt(distSq)
          const fade = Math.pow(1 - dist / maxDist, cfg.linkCurveExponent)
          const cursorBoost = Math.max(proximity[i], proximity[j])
          const alpha = Math.min(
            0.78,
            (fade * cfg.linkBaseAlpha + fade * cursorBoost * cfg.linkCursorBoost) *
              intensity.linkAlpha,
          )

          const isCyanPair = a.color.g > 180 || b.color.g > 180
          const isVioletPair = a.color.r > 100 || b.color.r > 100

          if (cursorBoost > 0.25) {
            ctx.strokeStyle = `rgba(0, 132, 255, ${alpha.toFixed(3)})`
            ctx.lineWidth = cfg.linkWidthNearCursor
          } else if (isVioletPair && !isCyanPair) {
            ctx.strokeStyle = `rgba(116, 94, 248, ${(alpha * 0.92).toFixed(3)})`
            ctx.lineWidth = cfg.linkWidth
          } else if (isCyanPair) {
            ctx.strokeStyle = `rgba(0, 168, 245, ${alpha.toFixed(3)})`
            ctx.lineWidth = cfg.linkWidth
          } else {
            ctx.strokeStyle = `rgba(0, 102, 255, ${alpha.toFixed(3)})`
            ctx.lineWidth = cfg.linkWidth
          }

          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }
      }
    }

    // 4. Draw temporary interconnected network lines around the active cursor
    if (cursorActive) {
      ctx.lineWidth = cfg.cursorLineWidth
      for (let i = 0; i < particles.length; i += 1) {
        const prox = proximity[i]
        if (prox <= 0.02) continue

        const p = particles[i]
        const alpha = Math.min(0.68, prox * cfg.cursorLineAlpha * intensity.linkAlpha)

        ctx.strokeStyle = `rgba(0, 150, 255, ${alpha.toFixed(3)})`
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(pointer.x, pointer.y)
        ctx.stroke()
      }
    }

    // 5. Draw defined particle cores with subtle glow halos
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i]
      const twinkle = 0.92 + 0.08 * Math.sin(nowSec * 1.6 + p.phase)
      const boost = proximity[i] * 0.14
      const coreAlpha = Math.min(0.95, p.alpha * twinkle * intensity.particleAlpha + boost)
      const haloAlpha = coreAlpha * cfg.haloOpacityScale

      // Soft outer halo (subtle, no heavy blur)
      ctx.fillStyle = `rgba(${p.color.r}, ${p.color.g}, ${p.color.b}, ${haloAlpha.toFixed(3)})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.radius * cfg.haloRadiusScale, 0, Math.PI * 2)
      ctx.fill()

      // Defined particle core
      ctx.fillStyle = `rgba(${p.color.r}, ${p.color.g}, ${p.color.b}, ${coreAlpha.toFixed(3)})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2)
      ctx.fill()
    }

    animationFrameId = window.requestAnimationFrame(drawFrame)
  }

  function startLoop() {
    if (isDestroyed || isPaused || isReducedMotion || animationFrameId !== null) return
    lastTime = 0
    animationFrameId = window.requestAnimationFrame(drawFrame)
  }

  function stopLoop() {
    if (animationFrameId !== null) {
      window.cancelAnimationFrame(animationFrameId)
      animationFrameId = null
    }
  }

  function handlePointerMove(event) {
    if (event.pointerType === 'touch') return
    pointer.targetX = event.clientX
    pointer.targetY = event.clientY
    pointer.lastMoveTime = performance.now() * 0.001

    if (!pointer.inside) {
      pointer.x = event.clientX
      pointer.y = event.clientY
      pointer.inside = true
    }
  }

  function handlePointerLeave() {
    pointer.inside = false
  }

  function handleWindowBlur() {
    pointer.inside = false
  }

  function handleVisibilityChange() {
    isPaused = document.hidden
    onVisibilityChange(isPaused)
    if (isPaused) {
      stopLoop()
    } else {
      startLoop()
    }
  }

  function handleReducedMotionChange(event) {
    isReducedMotion = event.matches
    if (isReducedMotion) {
      stopLoop()
      clearCanvas()
    } else {
      startLoop()
    }
  }

  resize()
  onVisibilityChange(isPaused)

  window.addEventListener('resize', resize, { passive: true })
  window.addEventListener('pointermove', handlePointerMove, { passive: true })
  document.documentElement.addEventListener('pointerleave', handlePointerLeave)
  window.addEventListener('blur', handleWindowBlur)
  document.addEventListener('visibilitychange', handleVisibilityChange)

  if (reducedMotionQuery.addEventListener) {
    reducedMotionQuery.addEventListener('change', handleReducedMotionChange)
  } else if (reducedMotionQuery.addListener) {
    reducedMotionQuery.addListener(handleReducedMotionChange)
  }

  startLoop()

  return () => {
    isDestroyed = true
    stopLoop()
    window.removeEventListener('resize', resize)
    window.removeEventListener('pointermove', handlePointerMove)
    document.documentElement.removeEventListener('pointerleave', handlePointerLeave)
    window.removeEventListener('blur', handleWindowBlur)
    document.removeEventListener('visibilitychange', handleVisibilityChange)

    if (reducedMotionQuery.removeEventListener) {
      reducedMotionQuery.removeEventListener('change', handleReducedMotionChange)
    } else if (reducedMotionQuery.removeListener) {
      reducedMotionQuery.removeListener(handleReducedMotionChange)
    }
  }
}
