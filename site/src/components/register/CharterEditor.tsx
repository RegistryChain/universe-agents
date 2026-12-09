'use client'

import { CAPACITIES, type CharterDraft, type Person } from '@/lib/register'
import styles from './Charter.module.css'

export function CharterEditor({ charter, onChange }: { charter: CharterDraft; onChange(value: CharterDraft): void }) {
  const set = <K extends keyof CharterDraft>(key: K, value: CharterDraft[K]) => onChange({ ...charter, [key]: value })
  const person = (index: number, patch: Partial<Person>) => set('people', charter.people.map((p, i) => i === index ? { ...p, ...patch } : p))
  return (
    <div className={styles.editor}>
      <label className="field">
        <span>Intent</span>
        <textarea rows={4} maxLength={500} value={charter.intent} onChange={(e) => set('intent', e.target.value)} placeholder="What this corporation exists to do, and what it will not do." />
        <small>Optional; 20–500 characters when given. {charter.intent.trim().length}/500</small>
      </label>
      <fieldset className={styles.people}>
        <legend>People and their capacity</legend>
        <p className="hint">Declare who acts for the corporation and in what capacity. These declarations do not grant wallet permissions.</p>
        {charter.people.map((p, i) => (
          <div className={styles.person} key={i}>
            <label className="field"><span>Name (optional)</span><input maxLength={80} value={p.name ?? ''} onChange={(e) => person(i, { name: e.target.value })} /></label>
            <label className="field"><span>Wallet address · person {i + 1}</span><input autoComplete="off" spellCheck={false} placeholder="0x…" value={p.wallet} onChange={(e) => person(i, { wallet: e.target.value })} /></label>
            <label className="field"><span>Capacity</span><select value={p.capacity} onChange={(e) => person(i, { capacity: e.target.value as Person['capacity'] })}>{CAPACITIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
            <button type="button" className="btn btn-ghost" onClick={() => set('people', charter.people.filter((_, n) => n !== i))}>Remove person {i + 1}</button>
          </div>
        ))}
        <button type="button" className="btn btn-ghost" disabled={charter.people.length >= 8} onClick={() => set('people', [...charter.people, { wallet: '', capacity: 'operator' }])}>Add person ({charter.people.length}/8)</button>
      </fieldset>
      <label className="field"><span>Swarm · agents working under this corporation</span><textarea rows={2} placeholder="137, 204, 305" value={charter.swarm} onChange={(e) => set('swarm', e.target.value)} /><small>Up to 12 ERC-8004 agent IDs on BNB Chain. Separate IDs with commas or spaces.</small></label>
      <label className="field"><span>Public contact email</span><input type="email" value={charter.contact} onChange={(e) => set('contact', e.target.value)} placeholder="hello@example.com" /><small>Optional. Anyone can read this address.</small></label>
      <label className="field"><span>Spending rules you declare (optional)</span><input maxLength={200} value={charter.limits ?? ''} onChange={(e) => set('limits', e.target.value)} /><small>Shown on your page as your own statement. Nobody can verify it: a Binance Agentic Wallet keeps its limits inside Binance.</small></label>
      <p className="notice">Your charter is a public declaration, stored on chain with the registration file. Add only information you intend to publish.</p>
    </div>
  )
}
