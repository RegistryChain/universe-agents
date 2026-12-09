import Link from 'next/link'
import { BscScanLink } from '@/components/BscScan'
import type { Charter } from '@/lib/register'
import { XHUMAN } from '@/lib/bsc/config'
import styles from './Corporation.module.css'

export function CorporationCharter({ charter }: { charter: Charter | null }) {
  return <section className="record-section" aria-labelledby="corporation-charter">
    <div className="record-section-heading"><h2 id="corporation-charter">Charter</h2><span>Declared by the owner</span></div>
    {charter ? <div className={styles.charter}>
      {charter.intent && <p>{charter.intent}</p>}
      {charter.people.length > 0 && <><h3>People and capacity</h3><ul>{charter.people.map((p) => <li key={p.wallet.toLowerCase()}>{p.name && <strong>{p.name} · </strong>}<span>{p.capacity}</span><br /><BscScanLink kind="address" value={p.wallet} /></li>)}</ul></>}
      {charter.swarm.length > 0 && <><h3>Swarm</h3><p className={styles.actions}>{charter.swarm.map((id, i) => <Link key={i} className="record-badge" href={`/agent/${id}`}>Agent #{id}</Link>)}</p></>}
      {charter.contact && <p>Public contact: <a href={`mailto:${charter.contact}`}>{charter.contact}</a></p>}
    </div> : <p className="record-empty">No charter published in the indexed registration file.</p>}
  </section>
}

export function KyaPanel({ owner, agentWallet, charter, kyc, humans, claimed }: { owner: string; agentWallet: string; charter: Charter | null; kyc: Set<string>; humans: Set<string>; claimed: boolean }) {
  const wallets = [owner, agentWallet].filter(Boolean)
  const kycFound = wallets.some((w) => kyc.has(w.toLowerCase()))
  const humanFound = wallets.some((w) => humans.has(w.toLowerCase()))
  const signals = [
    { title: 'Owner KYC', yes: kycFound, meaning: 'A Binance Account Bound token is held by the owner or agent wallet.' },
    { title: 'Verified human', yes: humanFound, meaning: `xHuman marks the owner: ${humans.has(owner.toLowerCase()) ? 'yes' : 'no'}; agent wallet: ${agentWallet ? humans.has(agentWallet.toLowerCase()) ? 'yes' : 'no' : 'not listed'}.` },
    { title: 'Agent ID name claimed', yes: claimed, meaning: 'The owner or agent wallet has claimed a public Agent ID name page.' },
    ...(charter?.people ?? []).map((p) => ({ title: `${p.name || p.wallet} · ${p.capacity}`, yes: kyc.has(p.wallet.toLowerCase()), meaning: 'This declared person’s wallet holds a Binance Account Bound token.' })),
  ]
  return <section className="record-section" aria-labelledby="corporation-kya">
    <div className="record-section-heading"><h2 id="corporation-kya">Know your agent</h2><span>KYA · live chain signals</span></div>
    <ul className={styles.checklist}>{signals.map((signal, i) => <li key={i}><span className={signal.yes ? 'pill pill-verified' : 'pill'}>{signal.yes ? 'Yes' : 'No'}</span><div><strong>{signal.title}</strong><p>{signal.meaning}</p></div></li>)}</ul>
    <p className="hint">Verified human is a third-party signal from twin3/xHuman. Binder: <BscScanLink kind="address" value={XHUMAN} />. A failed read is shown as No. These checks do not establish service quality or any legal registration.</p>
    <Link className="btn btn-ghost" href="/verify">Present a passport proof</Link>
  </section>
}
