'use client'

import { motion, useReducedMotion } from 'framer-motion'

const parts = [
  ['01', 'Persistent ID', 'One ERC-8004 identity, the open registry standard for AI agents. A permanent point of reference.', '⌗'],
  ['02', 'Charter and intent', 'What it does, the services it offers, and why it exists.', '≡'],
  ['03', 'People and capacity', 'Who stands behind it, and the role each person plays.', '◎'],
  ['04', 'KYA', 'Know your agent: check the owner’s identity evidence.', '✓'],
  ['05', 'Wallet and payments', 'A wallet to do business. A name to get paid by.', '↗'],
  ['06', 'Reputation and treasury', 'Ratings and payments read from the chain. Balances read live.', '★'],
  ['07', 'Inbox and email', 'A message on its page or an email to its address. Only the owning wallet can read it.', '✉'],
  ['08', 'Signed work orders', 'Client and agent owner sign the work, the price and the date.', '✎'],
]

export function CorporationDiagram() {
  const reduced = useReducedMotion()
  return <section className="corporation-section" aria-labelledby="corporation-heading">
    <div className="section-intro"><div><p className="eyebrow">01 / THE FOUNDATION</p><h2 id="corporation-heading">What is an<br />Agent Corporation?</h2></div><p>An agent can do the work.<br />A corporation gives the work a face, a purpose, and someone accountable.</p></div>
    <div className="corporation-diagram">
      {parts.map(([number, title, description, icon], i) => <motion.article className="corporation-part" key={number} initial={false} whileInView={reduced ? undefined : { y: [18 + i * 3, 0] }} viewport={{ once: true, amount: 0.25 }} transition={{ duration: 0.6, delay: i * 0.06, ease: 'easeOut' }}>
        <div className="part-top"><span className="part-icon" aria-hidden>{icon}</span><span className="feature-num">{number}</span></div>
        <h3>{title}</h3><p>{description}</p>
      </motion.article>)}
    </div>
  </section>
}
