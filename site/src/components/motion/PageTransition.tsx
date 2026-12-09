'use client'

import { motion, useReducedMotion } from 'framer-motion'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

export function PageTransition({ children }: { children: ReactNode }) {
  const path = usePathname()
  const reduced = useReducedMotion()
  return <motion.div key={path} initial={false} animate={reduced ? undefined : { y: [5, 0] }} transition={{ duration: 0.25 }}>{children}</motion.div>
}
