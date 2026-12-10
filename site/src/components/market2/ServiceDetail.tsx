'use client'

import Link from 'next/link'
import { useState } from 'react'
import { CopyText } from '@/components/CopyText'
import type { PaidEndpoint, PayTo, ServiceAnswer, VerifyAnswer } from '@/lib/x402/types'
import { count, curlText, domainHref, endpointPath, networkName } from './helpers'
import { Failure, Loading, PaymentOptions, ServiceImage, VerificationStatus } from './Shared'
import { errorMessage, readResponse, useRemote } from './useRemote'
import styles from './market2.module.scss'

export function Payees({ payTo }: { payTo: PayTo[] }) {
  return <section className={styles.section} aria-labelledby="payees-heading"><h2 id="payees-heading">Who gets paid</h2>
    {!payTo.length && <p className="muted">No pay-to wallet is listed.</p>}
    {payTo.map((payee, i) => <div className={styles.card} key={`${payee.address}:${i}`}>
      <CopyText text={payee.address} />
      <p>{payee.networks.map(networkName).join(' · ') || 'Network not listed'}</p>
      <p>{payee.kyc === null ? 'Not checked' : payee.kyc ? 'Holds a Binance KYC token' : 'No Binance KYC token'}</p>
      <div className={styles.actions}>
        {payee.name && <Link href={`/name/${encodeURIComponent(payee.name.replace(/\.ai$/i, ''))}`}>{payee.name.replace(/\.ai$/i, '')}.ai</Link>}
        {payee.agentId && <Link href={`/agent/${encodeURIComponent(payee.agentId)}`}>Agent Corporation #{payee.agentId}</Link>}
        <Link href={`/check?q=${encodeURIComponent(payee.address)}`}>Run the full trust check</Link>
      </div>
    </div>)}
  </section>
}
export function EndpointCard({ endpoint, serviceId }: { endpoint: PaidEndpoint; serviceId: string }) {
  const [answer, setAnswer] = useState<VerifyAnswer>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const verification = answer?.verification ?? endpoint.verification
  return <article className={styles.card}>
    <div className={styles.endpointHeading}><span className="pill">{endpoint.method}</span><h3 className={styles.mono}>{endpointPath(endpoint.url)}</h3></div>
    <CopyText text={endpoint.url} />
    <p>{endpoint.description}</p>
    <PaymentOptions options={endpoint.options} />
    {endpoint.usage.calls30d != null && endpoint.usage.payers30d != null ? <p>{count(endpoint.usage.calls30d)} calls and {count(endpoint.usage.payers30d)} payers in 30 days</p> : endpoint.usage.calls30d != null ? <p>{count(endpoint.usage.calls30d)} calls in 30 days</p> : endpoint.usage.payers30d != null ? <p>{count(endpoint.usage.payers30d)} payers in 30 days</p> : <p className="muted">Reported use: —</p>}
    <div aria-live="polite" role="status"><VerificationStatus verification={verification} />
      {verification.status === 'changed' && <><p>It asks now:</p><PaymentOptions options={verification.options ?? []} copy /></>}
    </div>
    <button className="btn btn-ghost" type="button" disabled={busy} onClick={async () => {
      if (busy) return
      setBusy(true); setError('')
      try {
        const response = await fetch('/api/x402/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: serviceId, endpoint: endpoint.id }) })
        setAnswer(await readResponse<VerifyAnswer>(response))
      } catch (error) { setError(errorMessage(error)) } finally { setBusy(false) }
    }}>{busy ? 'Checking…' : 'Check now'}</button>
    {busy && <p role="status">Checking the endpoint without paying…</p>}
    {error && <Failure error={error} />}
    <details><summary>Parameters</summary>
      {!endpoint.params.length ? <p>No parameters are listed.</p> : <dl className={styles.params}>{endpoint.params.map((param, i) => <div key={`${param.in}:${param.name}:${i}`}>
        <dt className={styles.mono}>{param.name}</dt><dd>{param.in} · {param.type} · {param.required ? 'Required' : 'Optional'}<p>{param.description}</p>{param.example !== undefined && <><span>Example</span><pre className={styles.raw}>{typeof param.example === 'string' ? param.example : JSON.stringify(param.example, null, 2)}</pre></>}</dd>
      </div>)}</dl>}
    </details>
    <details><summary>Try the unpaid call</summary><CopyText text={curlText(endpoint.url, endpoint.method)} /><p>Without payment it answers 402 with the price.</p></details>
  </article>
}
export function DetailContent({ data }: { data: ServiceAnswer }) {
  const { service, endpoints, payTo, endpointsShown } = data
  const href = domainHref(service.domain)
  return <>
    <header className={styles.heading}>
      <div className={styles.identity}><ServiceImage name={service.name} image={service.image} /><h1>{service.name}</h1></div>
      <p className={styles.mono}>{href ? <a href={href} target="_blank" rel="noreferrer nofollow">{service.domain} ↗</a> : service.domain}</p>
      <div className={styles.badges}><span className="pill">{service.category}</span>{service.tags.map(tag => <span key={tag} className="pill">{tag}</span>)}</div>
      <div className={styles.actions}>{service.source === 'bsc' ? <>
        {service.agentId ? <><Link className="pill" href={`/agent/${encodeURIComponent(service.agentId)}`}>Agent Corporation</Link><Link className="btn" href={`/contract?agent=${encodeURIComponent(service.agentId)}`}>Contract this agent</Link></> : <span className="pill">Agent Corporation</span>}
      </> : <span className="pill">From the x402 discovery list · not an Agent Corporation</span>}</div>
      <p>{service.description}</p>
      {service.source === 'bsc' && !service.confirmed && <span className="pill">Declares x402 · not confirmed</span>}
    </header>
    <Payees payTo={payTo} />
    <section className={styles.section} aria-labelledby="endpoints-heading"><h2 id="endpoints-heading">Endpoints</h2>
      <p>{endpointsShown < service.endpointCount ? `Showing the ${count(endpointsShown)} most used of ${count(service.endpointCount)}.` : `${count(endpointsShown)} of ${count(service.endpointCount)} endpoints`}</p>
      {!endpoints.length && <p className="notice">No endpoints are listed.</p>}
      {endpoints.map(endpoint => <EndpointCard key={endpoint.id} endpoint={endpoint} serviceId={service.id} />)}
    </section>
  </>
}
export function ServiceDetail({ id }: { id: string }) {
  const { data, error, status, retry } = useRemote<ServiceAnswer>(`/api/x402/services/${encodeURIComponent(id)}`)
  return <div className={styles.root}>
    <Link className={styles.back} href="/marketplace2">← Paid services</Link>
    {error ? <Failure error={status === 404 ? 'This service is not in the catalogue.' : error} onRetry={status === 404 ? undefined : retry} /> : data ? <DetailContent key={id} data={data} /> : <Loading label="Loading service…" />}
  </div>
}
