'use client'

import { motion, useMotionValue, useSpring } from 'framer-motion'
import { useEffect, useRef, type ReactNode } from 'react'
import { usePointerMotion } from './usePointerMotion'
import styles from './Motion.module.css'

/** Wrap one real link or button. Its focus, semantics and click target remain intact. */
export function Magnetic({ children, className, strength = 5 }: { children: ReactNode; className?: string; strength?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const enabled = usePointerMotion(ref)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const springX = useSpring(x, { stiffness: 180, damping: 19, mass: 0.3 })
  const springY = useSpring(y, { stiffness: 180, damping: 19, mass: 0.3 })
  useEffect(() => {
    if (!enabled) { x.set(0); y.set(0); springX.jump(0); springY.jump(0); return }
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || !ref.current) return
      const box = ref.current.getBoundingClientRect()
      const dx = event.clientX - box.left - box.width / 2
      const dy = event.clientY - box.top - box.height / 2
      const nearby = Math.abs(dx) < box.width / 2 + 30 && Math.abs(dy) < box.height / 2 + 30
      const amount = Math.min(Math.max(strength, 0), 10)
      x.set(nearby ? Math.max(-1, Math.min(1, dx / (box.width / 2 + 30))) * amount : 0)
      y.set(nearby ? Math.max(-1, Math.min(1, dy / (box.height / 2 + 30))) * amount : 0)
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
  }, [enabled, strength, x, y, springX, springY])
  return <motion.span ref={ref} className={`${styles.magnetic} ${className ?? ''}`} style={{ x: springX, y: springY }}>{children}</motion.span>
}
