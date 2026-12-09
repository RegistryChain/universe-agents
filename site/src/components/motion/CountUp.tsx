'use client'

import { animate, useInView, useReducedMotion } from 'framer-motion'
import { useEffect, useRef } from 'react'

export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const visible = useInView(ref, { once: true })
  const reduced = useReducedMotion()
  const formatted = value.toLocaleString('en-US')
  useEffect(() => {
    if (!visible || reduced || !ref.current) return
    const controls = animate(0, value, { duration: 1.1, ease: 'easeOut', onUpdate: (n) => {
      if (ref.current) ref.current.textContent = Math.round(n).toLocaleString('en-US')
    } })
    return () => { controls.stop(); if (ref.current) ref.current.textContent = formatted }
  }, [visible, reduced, value, formatted])
  return <span className="count-up"><span className="count-size">{formatted}</span><span aria-hidden className="count-value" ref={ref}>{formatted}</span></span>
}
