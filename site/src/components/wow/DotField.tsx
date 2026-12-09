'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './DotField.module.css'

type Dot = { x: number; y: number; dx: number; dy: number; vx: number; vy: number; light: number }

/** A demand-driven canvas: no RAF is queued once the last pointer trail has settled. */
export function DotField() {
  const ref = useRef<HTMLCanvasElement>(null)
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d', { alpha: false })
    if (!canvas || !ctx) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const fine = matchMedia('(hover: hover) and (pointer: fine)')
    let dots: Dot[] = []
    let width = 0, height = 0, frame = 0, lastFrame = 0, moved = -Infinity
    let pointerX = -1000, pointerY = -1000
    const interactive = () => !reduced.matches && fine.matches && !document.hidden
    const draw = (now: number) => {
      frame = 0
      if (document.hidden) return
      const dt = Math.min(2, Math.max(0.25, (now - lastFrame) / 16.667 || 1))
      lastFrame = now
      const live = interactive() && now - moved < 1000
      const strength = live ? Math.max(0, 1 - (now - moved) / 1000) : 0
      let settling = false
      ctx.fillStyle = '#181A20'; ctx.fillRect(0, 0, width, height)
      for (const dot of dots) {
        const dx = dot.x - pointerX, dy = dot.y - pointerY
        const distance = Math.hypot(dx, dy)
        const influence = distance < 155 ? Math.pow(1 - distance / 155, 2) * strength : 0
        const targetX = distance > 0 ? dx / distance * influence * 20 : 0
        const targetY = distance > 0 ? dy / distance * influence * 20 : 0
        if (interactive()) {
          const damping = Math.pow(0.72, dt)
          dot.vx = (dot.vx + (targetX - dot.dx) * 0.10 * dt) * damping
          dot.vy = (dot.vy + (targetY - dot.dy) * 0.10 * dt) * damping
          dot.dx += dot.vx * dt; dot.dy += dot.vy * dt
          dot.light += (influence - dot.light) * (1 - Math.pow(influence > dot.light ? 0.55 : 0.92, dt))
          if (Math.abs(dot.dx) + Math.abs(dot.dy) + Math.abs(dot.vx) + Math.abs(dot.vy) > 0.025 || dot.light > 0.002) settling = true
          else { dot.dx = 0; dot.dy = 0; dot.vx = 0; dot.vy = 0; dot.light = 0 }
        } else { dot.dx = 0; dot.dy = 0; dot.vx = 0; dot.vy = 0; dot.light = 0 }
        const glow = dot.light
        ctx.fillStyle = `rgba(${Math.round(98 + 142 * glow)},${Math.round(103 + 82 * glow)},${Math.round(117 - 106 * glow)},${0.14 + glow * 0.66})`
        ctx.beginPath(); ctx.arc(dot.x + dot.dx, dot.y + dot.dy, 0.8 + glow * 1.7, 0, Math.PI * 2); ctx.fill()
      }
      if (interactive() && (live || settling)) frame = requestAnimationFrame(draw)
    }
    const wake = () => { if (!frame && !document.hidden) { lastFrame = performance.now(); frame = requestAnimationFrame(draw) } }
    const resize = () => {
      width = window.innerWidth; height = window.innerHeight
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      dots = []
      const gap = width > 1800 ? 36 : 28
      for (let y = 14; y < height; y += gap) for (let x = 14; x < width; x += gap) dots.push({ x, y, dx: 0, dy: 0, vx: 0, vy: 0, light: 0 })
      wake()
    }
    const move = (event: PointerEvent) => {
      if (!interactive() || event.pointerType === 'touch') return
      pointerX = event.clientX; pointerY = event.clientY; moved = performance.now(); wake()
    }
    const leave = () => { moved = -Infinity; wake() }
    const visibility = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = 0; moved = -Infinity
      if (!document.hidden) wake()
    }
    resize()
    window.addEventListener('resize', resize, { passive: true })
    window.addEventListener('pointermove', move, { passive: true })
    document.documentElement.addEventListener('pointerleave', leave)
    document.addEventListener('visibilitychange', visibility)
    reduced.addEventListener('change', visibility)
    fine.addEventListener('change', visibility)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', move)
      document.documentElement.removeEventListener('pointerleave', leave)
      document.removeEventListener('visibilitychange', visibility)
      reduced.removeEventListener('change', visibility)
      fine.removeEventListener('change', visibility)
    }
  }, [mounted])
  return mounted ? createPortal(<canvas ref={ref} aria-hidden="true" className={styles.field} />, document.body) : null
}
