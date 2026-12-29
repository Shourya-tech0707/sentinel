import { useEffect, useRef } from 'react'
import { startLiquidAuroraWaves } from '../animations/liquidAuroraWaves.js'
import '../styles/interactiveBackground.css'

/*
  Reusable Interactive Liquid Aurora + Magnetic Waves background.
  Mounted once above routes so transitions remain seamless and never restart.
  Never blocks clicks, focus, or scrolling (pointer-events: none).
*/
function InteractiveBackground({
  intensity = 'full',
  className = '',
}) {
  const canvasRef = useRef(null)
  const controllerRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined

    const controller = startLiquidAuroraWaves(canvas, { intensity })
    controllerRef.current = controller

    return () => {
      controller.destroy()
      controllerRef.current = null
    }
    // Mount once so the animation flows continuously across route changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    controllerRef.current?.setIntensity(intensity)
  }, [intensity])

  return (
    <div
      className={`interactive-bg interactive-bg--${intensity} ${className}`.trim()}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="interactive-bg__canvas" />
      <div className="interactive-bg__readability-veil" />
    </div>
  )
}

export default InteractiveBackground
