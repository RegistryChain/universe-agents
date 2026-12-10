'use client'

import { useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { CopyText } from '@/components/CopyText'
import type { PayOption, Verification } from '@/lib/x402/types'
import { networkName, statusLabel, timeAgo } from './helpers'
import styles from './market2.module.scss'

export function ServiceImage({ name, image }: { name: string; image: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  if (!image.startsWith('https://') || broken === image) return <Avatar name={name} image="" size={48} />
  // eslint-disable-next-line @next/next/no-img-element -- catalogue images use arbitrary hosts
  return <img className={styles.image} src={image} alt="" width={48} height={48} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(image)} ref={el => { if (el?.complete && !el.naturalWidth) setBroken(image) }} />
}
export function Loading({ label = 'Loading paid services…' }: { label?: string }) {
  return <div role="status" aria-live="polite"><p>{label}</p>{[0, 1, 2].map(i => <div key={i} className={styles.skeleton} aria-hidden="true" />)}</div>
}
export function Failure({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return <div className="notice" role="alert"><p>{error}</p>{onRetry && <button className="btn btn-ghost" type="button" onClick={onRetry}>Try again</button>}</div>
}
export function VerificationStatus({ verification }: { verification: Verification }) {
  return <div className={styles.status}>
    <span className={`pill ${verification.status === 'verified' ? 'pill-verified' : verification.status === 'changed' ? 'pill-warn' : ''}`}>{statusLabel(verification.status)}</span>
    {verification.checkedAt && <time dateTime={verification.checkedAt}>{timeAgo(verification.checkedAt)}</time>}
    {verification.latencyMs != null && <span>{verification.latencyMs.toLocaleString('en-US')} ms</span>}
    {verification.note && <p>{verification.note}</p>}
  </div>
}
export function PaymentOptions({ options, copy = false }: { options: PayOption[]; copy?: boolean }) {
  if (!options.length) return <p className="muted">No readable payment options.</p>
  return <div className={styles.scroll}><table className={styles.options}>
    <caption className={styles.srOnly}>Payment options</caption>
    <thead><tr><th scope="col">Amount and token</th><th scope="col">Network</th><th scope="col">Pay-to wallet</th></tr></thead>
    <tbody>{options.map((option, i) => <tr key={`${option.network}:${option.asset}:${option.payTo}:${i}`}>
      <td>{option.amount === null ? 'Price not readable' : `${option.amount} ${option.symbol ?? option.asset}`}{option.note && <small>{option.note}</small>}{option.amount === null && <small className={styles.mono}>{option.symbol ?? option.asset} · {option.amountRaw} raw units</small>}</td>
      <td>{option.networkName || networkName(option.network)}</td>
      <td className={styles.mono}>{copy ? <CopyText text={option.payTo} /> : <abbr title={option.payTo}>{option.payTo.length > 20 ? `${option.payTo.slice(0, 8)}…${option.payTo.slice(-6)}` : option.payTo}</abbr>}</td>
    </tr>)}</tbody>
  </table></div>
}
