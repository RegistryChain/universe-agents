'use client'

import { motion, useMotionTemplate, useMotionValue, useSpring } from 'framer-motion'
import { useEffect, useRef, type ReactNode } from 'react'
import { usePointerMotion } from './usePointerMotion'
import styles from './Motion.module.css'

export function Tilt({ children, className, degrees = 3 }: { children: ReactNode; className?: string; degrees?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const enabled = usePointerMotion(ref)
  const rx = useMotionValue(0)
  const ry = useMotionValue(0)
  const rotateX = useSpring(rx, { stiffness: 160, damping: 23 })
  const rotateY = useSpring(ry, { stiffness: 160, damping: 23 })
  const px = useMotionValue(50)
  const py = useMotionValue(50)
  const light = useMotionValue(0)
  const opacity = useSpring(light, { stiffness: 120, damping: 24 })
  const background = useMotionTemplate`radial-gradient(280px circle at ${px}% ${py}%, rgba(240,185,11,.10), transparent 75%)`
  useEffect(() => {
    if (!enabled) { rx.set(0); ry.set(0); light.set(0); rotateX.jump(0); rotateY.jump(0); opacity.jump(0) }
  }, [enabled, rx, ry, light, rotateX, rotateY, opacity])
  const reset = () => { rx.set(0); ry.set(0); light.set(0) }
  return <motion.div ref={ref} className={`${styles.tilt} ${className ?? ''}`} style={{ rotateX, rotateY, transformPerspective: 900 }}
    onPointerMove={enabled ? (event) => {
      if (event.pointerType === 'touch') return
      const box = event.currentTarget.getBoundingClientRect()
      const x = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width))
      const y = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height))
      const max = Math.min(Math.max(degrees, 0), 6)
      rx.set((0.5 - y) * max * 2); ry.set((x - 0.5) * max * 2)
      px.set(x * 100); py.set(y * 100); light.set(1)
    } : undefined} onPointerLeave={reset}>
    {children}
    <motion.span aria-hidden className={styles.highlight} style={{ background, opacity }} />
  </motion.div>
}
