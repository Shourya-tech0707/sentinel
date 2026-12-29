/*
  SENTINEL Interactive Liquid Aurora + Magnetic Waves Engine
  --------------------------------------------------------
  Pure Canvas 2D renderer — zero React re-renders on pointer move or frame.
  Replaces the legacy particle network completely.

  Features:
    - Smooth organic Liquid Aurora ribbons (Light & Dark palettes)
    - Vertical cursor tinting (top = lighter/cleaner, bottom = richer blue)
    - Horizontal cursor flow shifting & soft luminous aura
    - 3D-feeling Magnetic Wave Lines gently attracted toward the cursor
    - Subtle expanding liquid ripples on click/tap
    - Smooth idle return, tab-visibility pause, prefers-reduced-motion fallback
    - Instant Light <-> Dark palette interpolation via MutationObserver
*/

const LIGHT_PALETTE = {
  baseTop: [255, 255, 255],      // #FFFFFF
  baseMid: [240, 247, 255],      // #F0F7FF
  baseBottom: [199, 226, 255],   // #C7E2FF
  iceBlue: [199, 226, 255],      // #C7E2FF
  skyBlue: [118, 181, 255],      // #76B5FF
  electricBlue: [37, 99, 235],   // #2563EB
  auraCore: [118, 181, 255],     // #76B5FF
  waveBack: [37, 99, 235],       // #2563EB
  waveMid: [59, 130, 246],       // sky-electric bridge
  waveFront: [118, 181, 255],    // #76B5FF
  ripple: [37, 99, 235],         // #2563EB
}

const DARK_PALETTE = {
  baseTop: [3, 7, 18],           // #030712
  baseMid: [7, 21, 47],          // #07152F
  baseBottom: [11, 40, 96],      // #0B2860
  iceBlue: [11, 40, 96],         // #0B2860
  skyBlue: [29, 78, 216],        // #1D4ED8
  electricBlue: [56, 189, 248],  // #38BDF8
  auraCore: [56, 189, 248],      // #38BDF8
  waveBack: [29, 78, 216],       // #1D4ED8
  waveMid: [37, 99, 235],
  waveFront: [56, 189, 248],     // #38BDF8
  ripple: [56, 189, 248],        // #38BDF8
}

// Page-specific visual intensity profiles
const INTENSITY_CONFIG = {
  full: {
    auroraAlpha: 1.0,
    waveAlpha: 1.0,
    cursorStrength: 1.0,
    rippleAlpha: 1.0,
    speed: 1.0,
    waveCountDesktop: 16,
    waveCountMobile: 9,
  },
  intro: {
    auroraAlpha: 1.05,
    waveAlpha: 0.92,
    cursorStrength: 0.85,
    rippleAlpha: 0.85,
    speed: 1.15,
    waveCountDesktop: 14,
    waveCountMobile: 8,
  },
  moderate: {
    auroraAlpha: 0.72,
    waveAlpha: 0.68,
    cursorStrength: 0.7,
    rippleAlpha: 0.65,
    speed: 0.8,
    waveCountDesktop: 12,
    waveCountMobile: 7,
  },
  subtle: {
    auroraAlpha: 0.52,
    waveAlpha: 0.5,
    cursorStrength: 0.55,
    rippleAlpha: 0.5,
    speed: 0.65,
    waveCountDesktop: 10,
    waveCountMobile: 6,
  },
  minimal: {
    auroraAlpha: 0.26,
    waveAlpha: 0.22,
    cursorStrength: 0.25,
    rippleAlpha: 0.22,
    speed: 0.42,
    waveCountDesktop: 7,
    waveCountMobile: 5,
  },
}

const MAX_RIPPLES = 6
const IDLE_DELAY_MS = 2200

function isDarkMode() {
  return document.documentElement.getAttribute('data-theme') === 'dark'
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function rgba(rgb, alpha) {
  const a = Math.max(0, Math.min(1, alpha))
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${a.toFixed(4)})`
}

function clonePalette(src) {
  const out = {}
  for (const key of Object.keys(src)) {
    out[key] = [...src[key]]
  }
  return out
}

function lerpPaletteInPlace(current, target, factor) {
  for (const key of Object.keys(target)) {
    const c = current[key]
    const t = target[key]
    c[0] += (t[0] - c[0]) * factor
    c[1] += (t[1] - c[1]) * factor
    c[2] += (t[2] - c[2]) * factor
  }
}

export function startLiquidAuroraWaves(canvas, options = {}) {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return () => {}

  const { onVisibilityChange } = options
  let config = INTENSITY_CONFIG[options.intensity] || INTENSITY_CONFIG.full

  let width = 1
  let height = 1
  let dpr = 1
  let isMobile = false
  let rafId = null
  let lastFrameTime = performance.now()
  let elapsed = 0
  let paused = document.hidden

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  let reducedMotion = reducedMotionQuery.matches

  // Smooth theme interpolation state
  let targetThemeDark = isDarkMode()
  let themeMix = targetThemeDark ? 1 : 0
  const pal = clonePalette(targetThemeDark ? DARK_PALETTE : LIGHT_PALETTE)

  // Cursor state (smoothed via lerp; drifts gently back to idle when inactive)
  const pointer = {
    active: false,
    lastInputAt: 0,
    targetX: 0.5,
    targetY: 0.42,
    x: 0.5,
    y: 0.42,
    presence: 0,
  }

  // Subtle expanding liquid ripples triggered by clicks/taps
  const ripples = []

  const resize = () => {
    const rect = canvas.parentElement
      ? canvas.parentElement.getBoundingClientRect()
      : { width: window.innerWidth, height: window.innerHeight }
    width = Math.max(1, Math.round(rect.width || window.innerWidth))
    height = Math.max(1, Math.round(rect.height || window.innerHeight))
    isMobile = width < 768
    dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.75)

    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    if (reducedMotion || paused) {
      drawFrame(0)
    }
  }

  const drawFrame = (dt) => {
    // 1. Update clock & theme interpolation
    const speed = config.speed
    if (!reducedMotion) {
      elapsed += dt * speed
    }

    const targetMix = targetThemeDark ? 1 : 0
    themeMix = lerp(themeMix, targetMix, reducedMotion ? 1 : Math.min(1, dt * 4.5))
    lerpPaletteInPlace(
      pal,
      targetThemeDark ? DARK_PALETTE : LIGHT_PALETTE,
      reducedMotion ? 1 : Math.min(1, dt * 5.0),
    )

    // 2. Smooth cursor easing & gradual idle return
    const nowMs = performance.now()
    if (pointer.active && nowMs - pointer.lastInputAt > IDLE_DELAY_MS) {
      pointer.active = false
    }

    if (!pointer.active || reducedMotion) {
      const idleX = 0.5 + Math.sin(elapsed * 0.24) * 0.08
      const idleY = 0.46 + Math.cos(elapsed * 0.19) * 0.06
      pointer.targetX = lerp(pointer.targetX, idleX, Math.min(1, dt * 1.4))
      pointer.targetY = lerp(pointer.targetY, idleY, Math.min(1, dt * 1.4))
      pointer.presence = lerp(pointer.presence, 0, Math.min(1, dt * 1.8))
    } else {
      pointer.presence = lerp(pointer.presence, 1, Math.min(1, dt * 5.5))
    }

    const followEase = reducedMotion ? 1 : Math.min(1, dt * 6.5)
    pointer.x = lerp(pointer.x, pointer.targetX, followEase)
    pointer.y = lerp(pointer.y, pointer.targetY, followEase)

    // Vertical position controls richness: top -> lighter white/midnight, bottom -> richer blue
    const richness = 0.25 + pointer.y * 0.75 * config.cursorStrength + (1 - config.cursorStrength) * 0.35
    const shiftX = (pointer.x - 0.5) * config.cursorStrength
    const cursorPxX = pointer.x * width
    const cursorPxY = pointer.y * height

    // 3. Base gradient (white -> ice blue -> soft sky in light; midnight -> deep navy in dark)
    const baseGrad = ctx.createLinearGradient(0, 0, width * 0.25 * shiftX, height)
    const midStop = lerp(0.56, 0.36, Math.min(1, Math.max(0, pointer.y * config.cursorStrength)))
    baseGrad.addColorStop(0, rgba(pal.baseTop, 1))
    baseGrad.addColorStop(midStop, rgba(pal.baseMid, 1))
    baseGrad.addColorStop(1, rgba(pal.baseBottom, 1))
    ctx.fillStyle = baseGrad
    ctx.fillRect(0, 0, width, height)

    // 4. Liquid Aurora overlapping translucent ribbons (organic sine-driven blobs)
    const aScale = config.auroraAlpha * (0.62 + richness * 0.52)
    const darkBoost = lerp(1.0, 1.18, themeMix)

    const lobes = [
      {
        cx: width * (0.22 + shiftX * 0.24 + Math.sin(elapsed * 0.31) * 0.11),
        cy: height * (0.72 + Math.cos(elapsed * 0.23) * 0.1 + pointer.y * 0.1),
        rx: Math.max(width, height) * (0.58 + Math.sin(elapsed * 0.27) * 0.06),
        color: pal.iceBlue,
        alpha: (themeMix > 0.5 ? 0.42 : 0.48) * aScale * darkBoost,
      },
      {
        cx: width * (0.78 - shiftX * 0.18 + Math.cos(elapsed * 0.26) * 0.12),
        cy: height * (0.66 + Math.sin(elapsed * 0.21) * 0.12 + pointer.y * 0.08),
        rx: Math.max(width, height) * (0.52 + Math.cos(elapsed * 0.19) * 0.05),
        color: pal.skyBlue,
        alpha: (themeMix > 0.5 ? 0.34 : 0.3) * aScale * darkBoost,
      },
      {
        cx: width * (0.5 + shiftX * 0.3 + Math.sin(elapsed * 0.18 + 1.4) * 0.18),
        cy: height * (0.86 + Math.cos(elapsed * 0.28 + 0.6) * 0.09),
        rx: Math.max(width, height) * (0.54 + Math.sin(elapsed * 0.22 + 1.2) * 0.06),
        color: pal.electricBlue,
        alpha: (themeMix > 0.5 ? 0.22 : 0.18) * aScale * darkBoost,
      },
      {
        cx: width * (0.34 + shiftX * 0.15 + Math.cos(elapsed * 0.2 + 2.1) * 0.14),
        cy: height * (0.28 + Math.sin(elapsed * 0.24 + 0.9) * 0.09 + pointer.y * 0.12),
        rx: Math.max(width, height) * 0.44,
        color: pal.skyBlue,
        alpha: (themeMix > 0.5 ? 0.16 : 0.12) * aScale,
      },
    ]

    for (let i = 0; i < lobes.length; i += 1) {
      const lobe = lobes[i]
      const g = ctx.createRadialGradient(lobe.cx, lobe.cy, 0, lobe.cx, lobe.cy, lobe.rx)
      g.addColorStop(0, rgba(lobe.color, lobe.alpha))
      g.addColorStop(0.52, rgba(lobe.color, lobe.alpha * 0.36))
      g.addColorStop(1, rgba(lobe.color, 0))
      ctx.fillStyle = g
      ctx.fillRect(0, 0, width, height)
    }

    // Soft top luminosity wash so cursor near top yields a clean predominantly white/midnight feel
    const topClearStrength = lerp(0.55, 0.08, pointer.y * config.cursorStrength) * (themeMix > 0.5 ? 0.65 : 1)
    const topGrad = ctx.createLinearGradient(0, 0, 0, height * 0.55)
    topGrad.addColorStop(0, rgba(pal.baseTop, topClearStrength))
    topGrad.addColorStop(1, rgba(pal.baseTop, 0))
    ctx.fillStyle = topGrad
    ctx.fillRect(0, 0, width, height * 0.55)

    // 5. Soft luminous area following the cursor
    if (pointer.presence > 0.01 && config.cursorStrength > 0.05) {
      const auraRadius = Math.max(width, height) * (isMobile ? 0.26 : 0.24)
      const auraAlpha = (themeMix > 0.5 ? 0.2 : 0.16) * pointer.presence * config.cursorStrength
      const aura = ctx.createRadialGradient(cursorPxX, cursorPxY, 0, cursorPxX, cursorPxY, auraRadius)
      aura.addColorStop(0, rgba(pal.auraCore, auraAlpha))
      aura.addColorStop(0.45, rgba(pal.skyBlue, auraAlpha * 0.38))
      aura.addColorStop(1, rgba(pal.skyBlue, 0))
      ctx.fillStyle = aura
      ctx.fillRect(0, 0, width, height)
    }

    // 6. Update active liquid ripples
    for (let i = ripples.length - 1; i >= 0; i -= 1) {
      const r = ripples[i]
      r.age += dt
      r.radius = r.age * (isMobile ? 220 : 280)
      if (r.age >= r.duration) {
        ripples.splice(i, 1)
      }
    }

    // 7. Magnetic 3D Wave Fabric Lines (thin flowing curves attracted toward cursor)
    const waveCount = isMobile ? config.waveCountMobile : config.waveCountDesktop
    const segments = isMobile ? 34 : 58
    const stepX = width / segments
    const magnetRadius = isMobile ? 160 : 240
    const magnetPull = (isMobile ? 26 : 46) * config.cursorStrength * pointer.presence

    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (let w = 0; w < waveCount; w += 1) {
      const depth = waveCount > 1 ? w / (waveCount - 1) : 0.5 // 0 = back, 1 = front
      const baseY = height * (0.24 + depth * 0.62)
      const amp = (18 + depth * 28) * (isMobile ? 0.72 : 1)
      const freq = 0.0022 + (1 - depth) * 0.0014
      const phase = elapsed * (0.48 + depth * 0.24) + w * 0.56

      const waveColor = depth < 0.38 ? pal.waveBack : depth < 0.74 ? pal.waveMid : pal.waveFront
      const baseAlpha =
        (themeMix > 0.5 ? 0.14 + depth * 0.24 : 0.11 + depth * 0.22) * config.waveAlpha
      const lineWidth = 0.65 + depth * 0.85

      ctx.beginPath()
      for (let s = 0; s <= segments; s += 1) {
        const x = s * stepX
        // Layered sinusoidal curves create an organic 3D silk/fabric drape
        let y =
          baseY +
          Math.sin(x * freq + phase) * amp +
          Math.cos(x * freq * 0.55 - phase * 0.68 + w * 0.4) * (amp * 0.42) +
          shiftX * Math.sin((x / width) * Math.PI) * 26 * (depth - 0.3)

        // Smooth Gaussian magnetic attraction toward the cursor
        if (magnetPull > 0.2) {
          const dx = x - cursorPxX
          const dy = y - cursorPxY
          const distSq = dx * dx + dy * dy
          const radSq = magnetRadius * magnetRadius
          if (distSq < radSq * 2.2) {
            const influence = Math.exp(-distSq / (radSq * 0.68))
            y -= dy * influence * (magnetPull / 110)
          }
        }

        // Subtle ripple wave distortion
        for (let rIdx = 0; rIdx < ripples.length; rIdx += 1) {
          const rp = ripples[rIdx]
          const dist = Math.hypot(x - rp.x, y - rp.y)
          const band = Math.abs(dist - rp.radius)
          if (band < 68) {
            const life = 1 - rp.age / rp.duration
            const wave = Math.cos((band / 68) * Math.PI * 0.5)
            y += Math.sin((dist - rp.radius) * 0.11) * wave * life * 14 * config.rippleAlpha
          }
        }

        if (s === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }

      // Soft horizontal fade at left/right viewport edges
      const lineGrad = ctx.createLinearGradient(0, 0, width, 0)
      lineGrad.addColorStop(0, rgba(waveColor, 0))
      lineGrad.addColorStop(0.16, rgba(waveColor, baseAlpha * 0.85))
      lineGrad.addColorStop(0.5, rgba(waveColor, baseAlpha))
      lineGrad.addColorStop(0.84, rgba(waveColor, baseAlpha * 0.85))
      lineGrad.addColorStop(1, rgba(waveColor, 0))

      ctx.strokeStyle = lineGrad
      ctx.lineWidth = lineWidth
      ctx.stroke()
    }

    // 8. Expanding liquid ripple rings
    if (config.rippleAlpha > 0.05) {
      for (let i = 0; i < ripples.length; i += 1) {
        const rp = ripples[i]
        const life = 1 - rp.age / rp.duration
        const alpha = (themeMix > 0.5 ? 0.24 : 0.16) * life * life * config.rippleAlpha
        if (alpha <= 0.004) continue

        ctx.beginPath()
        ctx.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2)
        ctx.strokeStyle = rgba(pal.ripple, alpha)
        ctx.lineWidth = 1.4 * life + 0.5
        ctx.stroke()
      }
    }
  }

  const loop = (now) => {
    if (paused || reducedMotion) {
      rafId = null
      return
    }
    const rawDt = (now - lastFrameTime) / 1000
    lastFrameTime = now
    const dt = Math.min(0.05, Math.max(0.001, rawDt))
    drawFrame(dt)
    rafId = window.requestAnimationFrame(loop)
  }

  const startLoop = () => {
    if (rafId !== null || paused || reducedMotion) return
    lastFrameTime = performance.now()
    rafId = window.requestAnimationFrame(loop)
  }

  const stopLoop = () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  // Event handlers (passive so scrolling & button clicks are never blocked)
  const updatePointer = (clientX, clientY) => {
    if (width <= 0 || height <= 0) return
    pointer.targetX = Math.max(0, Math.min(1, clientX / width))
    pointer.targetY = Math.max(0, Math.min(1, clientY / height))
    pointer.active = true
    pointer.lastInputAt = performance.now()
  }

  const onPointerMove = (e) => {
    updatePointer(e.clientX, e.clientY)
  }

  const onTouchMove = (e) => {
    if (e.touches && e.touches.length > 0) {
      updatePointer(e.touches[0].clientX, e.touches[0].clientY)
    }
  }

  const addRipple = (clientX, clientY) => {
    if (reducedMotion || config.rippleAlpha <= 0.05) return
    updatePointer(clientX, clientY)
    if (ripples.length >= MAX_RIPPLES) {
      ripples.shift()
    }
    ripples.push({
      x: clientX,
      y: clientY,
      age: 0,
      radius: 0,
      duration: 1.5,
    })
  }

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return
    addRipple(e.clientX, e.clientY)
  }

  const onPointerLeave = () => {
    pointer.active = false
  }

  const onVisibility = () => {
    paused = document.hidden
    onVisibilityChange?.(paused)
    if (paused) {
      stopLoop()
    } else {
      lastFrameTime = performance.now()
      drawFrame(0)
      startLoop()
    }
  }

  const onReducedMotionChange = (e) => {
    reducedMotion = e.matches
    if (reducedMotion) {
      stopLoop()
      ripples.length = 0
      drawFrame(0)
    } else {
      startLoop()
    }
  }

  // Watch html[data-theme] for live Light <-> Dark mode transitions
  const themeObserver = new MutationObserver(() => {
    targetThemeDark = isDarkMode()
    if (reducedMotion || paused) {
      drawFrame(0)
    }
  })
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })

  resize()
  drawFrame(0)
  onVisibilityChange?.(paused)

  window.addEventListener('resize', resize, { passive: true })
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('pointerdown', onPointerDown, { passive: true })
  window.addEventListener('touchmove', onTouchMove, { passive: true })
  document.addEventListener('mouseleave', onPointerLeave, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  reducedMotionQuery.addEventListener('change', onReducedMotionChange)

  startLoop()

  return {
    setIntensity(nextIntensity) {
      config = INTENSITY_CONFIG[nextIntensity] || INTENSITY_CONFIG.full
      if (reducedMotion || paused) {
        drawFrame(0)
      }
    },
    destroy() {
      stopLoop()
      themeObserver.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('touchmove', onTouchMove)
      document.removeEventListener('mouseleave', onPointerLeave)
      document.removeEventListener('visibilitychange', onVisibility)
      reducedMotionQuery.removeEventListener('change', onReducedMotionChange)
    },
  }
}
