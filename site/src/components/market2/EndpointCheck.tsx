'use client'

import { useState } from 'react'
import type { VerifyAnswer } from '@/lib/x402/types'
import { Failure, PaymentOptions, VerificationStatus } from './Shared'
import { errorMessage, readResponse } from './useRemote'
import styles from './market2.module.scss'

export function CheckResult({ answer }: { answer: VerifyAnswer }) {
  let raw = answer.raw ?? 'No payment demand returned.'
  if (answer.raw) { try { raw = JSON.stringify(JSON.parse(answer.raw), null, 2) } catch { /* Some endpoints return plain text. */ } }
  return <div className={`${styles.card} ${styles.checkResult}`} role="status" aria-live="polite">
    <VerificationStatus verification={answer.verification} />
    {answer.verification.status === 'changed' && <p>It asks now:</p>}
    <div className={styles.paymentScroll}><PaymentOptions options={answer.verification.options ?? []} /></div>
    {!!answer.verification.options?.length && <details><summary>Payment wallets</summary><div className={styles.paymentScroll}><PaymentOptions options={answer.verification.options} copy /></div></details>}
    <details><summary>Raw payment demand</summary><pre className={styles.raw} tabIndex={0}>{raw}</pre></details>
  </div>
}
export function EndpointCheck() {
  const [answer, setAnswer] = useState<VerifyAnswer>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <section className={styles.section} id="check" aria-labelledby="check-heading">
    <h2 id="check-heading">Check an endpoint</h2>
    <p>Selling a service? Paste its address to see whether it answers with a valid x402 payment demand.</p>
    <form className={styles.checkForm} onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      const form = new FormData(event.currentTarget)
      const url = String(form.get('url')).trim()
      try { if (new URL(url).protocol !== 'https:') throw new Error() } catch { setError('Enter a public HTTPS endpoint URL.'); return }
      setBusy(true); setError(''); setAnswer(undefined)
      try {
        const response = await fetch('/api/x402/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, method: form.get('method') }) })
        setAnswer(await readResponse<VerifyAnswer>(response))
      } catch (error) { setError(errorMessage(error)) } finally { setBusy(false) }
    }}>
      <label>Endpoint URL<input name="url" type="url" placeholder="https://" required disabled={busy} /></label>
      <label>Method<select name="method" disabled={busy}><option>GET</option><option>POST</option></select></label>
      <button className="btn" disabled={busy} type="submit">{busy ? 'Checking…' : 'Check'}</button>
    </form>
    {busy && <p role="status">Checking the endpoint without paying…</p>}
    {error && <Failure error={error} />}
    {answer && <CheckResult answer={answer} />}
  </section>
}
