import type { Charter } from '@/lib/register'
import styles from './Charter.module.css'

export function CharterSummary({ charter }: { charter?: Charter }) {
  if (!charter) return <p>No charter added</p>
  return <div className={styles.summary}>
    {charter.intent && <p>{charter.intent}</p>}
    {charter.people.length > 0 && <ul>{charter.people.map((p, i) => <li key={i}><strong>{p.name || p.capacity}</strong>{p.name && <> · {p.capacity}</>}<code>{p.wallet || 'Wallet needed'}</code></li>)}</ul>}
    {charter.swarm.length > 0 && <p>Swarm: {charter.swarm.map((id) => `#${id}`).join(', ')}</p>}
    {charter.contact && <p>Contact: {charter.contact}</p>}
    {charter.limits && <p>Spending rules you declare: {charter.limits}</p>}
  </div>
}
