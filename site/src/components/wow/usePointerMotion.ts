'use client'

import { useEffect, useState, type RefObject } from 'react'

/** No pointer listeners or animation while hidden, off screen, on touch, or reduced motion. */
export function usePointerMotion(ref: RefObject<HTMLElement | null>) {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const pointer = matchMedia('(hover: hover) and (pointer: fine)')
    let visible = false
    const update = () => setEnabled(visible && !document.hidden && !motion.matches && pointer.matches)
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update() })
    observer.observe(node)
    motion.addEventListener('change', update)
    pointer.addEventListener('change', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      observer.disconnect()
      motion.removeEventListener('change', update)
      pointer.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [ref])
  return enabled
}
