import { useEffect, useRef, useState } from 'react'

/*
  Lightweight IntersectionObserver hook for smooth scroll-triggered reveals.
  Immediately marks content visible when reduced motion is preferred.
*/
export function useScrollReveal(options = {}) {
  const { threshold = 0.14, rootMargin = '0px 0px -40px 0px', once = true } = options
  const ref = useRef(null)
  const [isVisible, setIsVisible] = useState(() => {
    if (typeof window === 'undefined') return true
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })

  useEffect(() => {
    if (isVisible && once) return undefined
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true)
      return undefined
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true)
          if (once) observer.unobserve(node)
        } else if (!once) {
          setIsVisible(false)
        }
      },
      { threshold, rootMargin },
    )

    observer.observe(node)
    return () => observer.disconnect()
  }, [threshold, rootMargin, once, isVisible])

  return [ref, isVisible]
}
