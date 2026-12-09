'use client'

import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import type { KycWallAgent } from './kycWall.pick'
import styles from './KycWall.module.css'

function PortraitRow({ agents, index, paused, onBroken }: { agents: KycWallAgent[]; index: number; paused: boolean; onBroken: (image: string) => void }) {
  const row = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(false)
  useEffect(() => {
    if (!row.current) return
    let visible = false
    const update = () => setActive(visible && !document.hidden)
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update() })
    observer.observe(row.current)
    document.addEventListener('visibilitychange', update)
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', update) }
  }, [])
  return <div ref={row} className={styles.row} data-active={active && !paused}>
    <div className={`${styles.track} ${index % 2 ? styles.reverse : ''}`} style={{ '--duration': `${Math.max(45, agents.length * 4.5)}s` } as CSSProperties}>
      {[false, true].map((copy) => <div key={String(copy)} className={styles.group} aria-hidden={copy || undefined} data-copy={copy}>
        {agents.map((agent) => <a key={agent.id} className={styles.portrait} href={`/agent/${agent.id}`} tabIndex={copy ? -1 : undefined}
          onPointerDown={copy ? (event) => event.preventDefault() : undefined}
          onFocus={copy ? undefined : (event) => { const link = event.currentTarget; requestAnimationFrame(() => link.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })) }}>
          {/* Remote agent pictures are intentionally not routed through Next's image optimizer. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={agent.image} alt={agent.name} width={56} height={56} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => onBroken(agent.image)} />
          <span className={styles.name} aria-hidden>{agent.name}</span>
        </a>)}
      </div>)}
    </div>
  </div>
}

export function KycWallClient({ wallets, agents }: { wallets: number; agents: KycWallAgent[] }) {
  const title = useId()
  const wall = useRef<HTMLElement>(null)
  const [broken, setBroken] = useState<Set<string>>(() => new Set())
  const [paused, setPaused] = useState(false)
  const remaining = agents.filter((agent) => !broken.has(agent.image))
  const rows = remaining.length >= 24 ? 3 : 2
  if (remaining.length < 8) return null
  const remove = (image: string) => setBroken((previous) => previous.has(image) ? previous : new Set([...previous, image]))
  return <section ref={wall} className={styles.wall} aria-labelledby={title}
    onPointerMove={(event) => {
      if (event.pointerType === 'touch' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const box = event.currentTarget.getBoundingClientRect()
      const position = Math.max(-1, Math.min(1, ((event.clientX - box.left) / box.width - 0.5) * 2))
      event.currentTarget.querySelectorAll<HTMLElement>(`.${styles.track}`).forEach((track, i) => {
        track.getAnimations().forEach((animation) => animation.updatePlaybackRate(1 + position * (i % 2 ? -0.35 : 0.35)))
      })
    }} onPointerLeave={() => wall.current?.querySelectorAll<HTMLElement>(`.${styles.track}`).forEach((track) => track.getAnimations().forEach((animation) => animation.updatePlaybackRate(1)))}>
    <div className={styles.heading}>
      <div><p className={styles.eyebrow}><span aria-hidden /> PEOPLE BEHIND THE AGENTS</p><h2 id={title}>Agents with a KYC&apos;d owner</h2></div>
      <div className={styles.meta}><p><strong>{wallets.toLocaleString('en-US')}</strong> holding wallets in the indexed sample</p><span>{remaining.length.toLocaleString('en-US')} distinct agent pictures</span></div>
    </div>
    <div className={styles.rows}>
      {Array.from({ length: rows }, (_, index) => <PortraitRow key={index} agents={remaining.filter((_, i) => i % rows === index)} index={index} paused={paused} onBroken={remove} />)}
    </div>
    <div className={styles.foot}><p>Owner or agent wallet holds a Binance Account Bound token. Identity evidence, not an endorsement.</p><button type="button" onClick={() => setPaused(!paused)} aria-pressed={paused}>{paused ? 'Resume motion' : 'Pause motion'}</button></div>
  </section>
}
