'use client'

import { useRef, useState } from 'react'

import { initialsOf } from '@/lib/directory/rows'

import { leaders } from './leaders.data'
import styles from './Leaders.module.css'

/** One row of tall portrait cards. The chosen card opens wide: a large picture of the person and what they said. */
export function Leaders() {
  const [open, setOpen] = useState(0)
  const track = useRef<HTMLDivElement>(null)
  // Owner's rule: only people we have a picture of are shown; the others stay in the data file and the sources doc.
  const shown = leaders.filter((leader) => leader.photo?.startsWith('/leaders/'))
  if (!shown.length) return null
  const show = (index: number) => {
    setOpen(index)
    // After the card has grown, bring it to the middle of the row. Only the row scrolls, never the page.
    setTimeout(() => {
      const row = track.current
      const card = row?.children[index] as HTMLElement | undefined
      if (!row || !card) return
      const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches
      row.scrollTo({ left: card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2, behavior: smooth ? 'smooth' : 'auto' })
    }, 380)
  }
  return <section className={styles.section} aria-labelledby="industry-leaders-heading">
    <p className={styles.eyebrow}>THE CASE FOR AGENT IDENTITY</p>
    <h2 id="industry-leaders-heading">Agent ID, by industry leaders</h2>
    <div className={styles.track} ref={track}>
      {shown.map((leader, index) => {
        const isOpen = index === open
        return <article className={styles.card} data-open={isOpen} key={`${leader.name}-${leader.sourceUrl}`}>
          <div className={styles.face} aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {leader.photo?.startsWith('/leaders/') ? <img src={leader.photo} alt="" width={400} height={400} loading="lazy" decoding="async" /> : <span>{initialsOf(leader.name)}</span>}
          </div>
          <div className={styles.mini}><strong>{leader.name}</strong><span>{leader.role} · {leader.org}</span></div>
          {/* Every statement is in the page; the closed cards only hide theirs. */}
          <div className={styles.body}>
            <p className={styles.role}>{leader.role} · {leader.org}</p>
            <h3>{leader.name}</h3>
            <blockquote><p>“{leader.quote}”</p>{leader.translation && <p className={styles.translation}>Our translation: {leader.translation}</p>}</blockquote>
            <div className={styles.foot}>
              <strong>{leader.org}</strong>
              <a href={leader.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label={`Source: ${leader.sourceLabel}, ${leader.date} (opens in a new tab)`}>{leader.sourceLabel} · <time dateTime={leader.date}>{leader.date}</time> <span aria-hidden>↗</span></a>
            </div>
          </div>
          {!isOpen && <button className={styles.pick} type="button" onClick={() => show(index)} aria-label={`Show what ${leader.name} said`} />}
        </article>
      })}
    </div>
    <p className={styles.note}>Public statements, quoted with their sources. Not endorsements of Open Agent. Photo of Vitalik Buterin: John Phillips for TechCrunch, CC BY 2.0.</p>
  </section>
}
