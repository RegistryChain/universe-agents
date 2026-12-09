'use client'

import { motion, useMotionValue, useSpring } from 'framer-motion'
import { useEffect, useRef, type ReactNode, type CSSProperties } from 'react'
import { usePointerMotion } from './usePointerMotion'

/** Decorative viewport parallax. Depth is the maximum travel in CSS pixels (default 12). */
export function Drift({ children, depth = 12, className, style }: { children: ReactNode; depth?: number; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null)
  const enabled = usePointerMotion(ref)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const springX = useSpring(x, { stiffness: 60, damping: 24, mass: 0.8 })
  const springY = useSpring(y, { stiffness: 60, damping: 24, mass: 0.8 })
  useEffect(() => {
    if (!enabled) { x.set(0); y.set(0); springX.jump(0); springY.jump(0); return }
    const amount = Math.max(-36, Math.min(36, depth))
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      x.set((event.clientX / window.innerWidth - 0.5) * amount * 2)
      y.set((event.clientY / window.innerHeight - 0.5) * amount * 2)
    }
    const reset = () => { x.set(0); y.set(0) }
    window.addEventListener('pointermove', move, { passive: true })
    document.documentElement.addEventListener('pointerleave', reset)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('pointermove', move)
      document.documentElement.removeEventListener('pointerleave', reset)
      window.removeEventListener('blur', reset)
    }
  }, [enabled, depth, x, y, springX, springY])
  return <motion.div ref={ref} className={className} style={{ ...style, x: springX, y: springY }}>{children}</motion.div>
}
