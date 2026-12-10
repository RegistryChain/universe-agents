'use client'

import Link from 'next/link'
import { useState } from 'react'
import { CopyText } from '@/components/CopyText'
import type { PaidEndpoint, PayTo, ServiceAnswer, VerifyAnswer } from '@/lib/x402/types'
import { categoryLabel, count, curlText, domainHref, endpointPath, networkList, networkName, priceLabel, statusLabel, timeAgo } from './helpers'
import { Failure, Loading, PaymentOptions, ServiceImage, VerificationStatus } from './Shared'
import { errorMessage, readResponse, useRemote } from './useRemote'
import styles from './market2.module.scss'

export function Payees({ payTo }: { payTo: PayTo[] }) {
  return <section aria-labelledby="payees-heading"><h2 id="payees-heading">Who gets paid</h2>
    {!payTo.length && <p className="muted">No pay-to wallet is listed.</p>}
    {payTo.map((payee, i) => <div className={styles.card} key={`${payee.address}:${i}`}>
      <CopyText text={payee.address} />
      <p>{payee.networks.map(networkName).join(' · ') || 'Network not listed'}</p>
      <p>{payee.kyc === null ? 'Not checked' : payee.kyc ? 'Holds a Binance KYC token' : 'No Binance KYC token'}</p>
      <div className={styles.actions}>
        {payee.name && <Link href={`/name/${encodeURIComponent(payee.name.replace(/\.ai$/i, ''))}`}>{payee.name.replace(/\.ai$/i, '')}.ai</Link>}
        {payee.agentId && <Link href={`/agent/${encodeURIComponent(payee.agentId)}`}>Agent #{payee.agentId}</Link>}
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
  const listedOption = endpoint.options.find(option => option.amount !== null)
  return <details className={styles.endpoint}>
    <summary className={styles.endpointSummary}>
      <span className={styles.endpointTitle}><span className={styles.method}>{endpoint.method}</span><span className={styles.endpointPath}>{endpointPath(endpoint.url)}</span><span className={styles.endpointDescription}>{endpoint.description || 'View request details and payment options.'}</span></span>
      <span className={styles.endpointSummaryMeta}><span className={styles.cellNote}>Listed price per call</span><span className={styles.price}>{listedOption ? `${listedOption.amount} ${listedOption.symbol ?? listedOption.asset}` : 'Price not readable'}</span><span className={styles.cellNote}>{statusLabel(verification.status)}</span></span>
    </summary>
    <div className={styles.endpointBody}>
      <div className={styles.checkStrip}><div aria-live="polite" role="status"><VerificationStatus verification={verification} /></div><button className="btn btn-ghost" type="button" disabled={busy} onClick={async () => {
        if (busy) return
        setBusy(true); setError('')
        try {
          const response = await fetch('/api/x402/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: serviceId, endpoint: endpoint.id }) })
          setAnswer(await readResponse<VerifyAnswer>(response))
        } catch (error) { setError(errorMessage(error)) } finally { setBusy(false) }
      }}>{busy ? 'Checking…' : 'Check now'}</button></div>
      <p className={styles.cellNote}>Checks the payment demand without spending funds. A live check is not a completed paid call.</p>
      {busy && <p role="status">Checking the endpoint without paying…</p>}
      {error && <Failure error={error} />}
      <h3>Listed price and payment network</h3>
      <PaymentOptions options={endpoint.options} />
      {verification.status === 'changed' && <div className={styles.changedPrice}><p>It asks now:</p><PaymentOptions options={verification.options ?? []} /></div>}
      <h3>Request URL</h3><CopyText text={endpoint.url} />
      <h3>Parameters</h3>
      {!endpoint.params.length ? <p className="muted">No parameters are listed.</p> : <dl className={styles.params}>{endpoint.params.map((param, i) => <div key={`${param.in}:${param.name}:${i}`}>
        <dt><span className={styles.mono}>{param.name}</span><span className={styles.paramRequired}>{param.required ? 'Required' : 'Optional'}</span></dt><dd><span className={styles.cellNote}>{param.in} · {param.type}</span><p>{param.description}</p>{param.example !== undefined && <><span className={styles.cellNote}>Example</span><pre className={styles.raw}>{typeof param.example === 'string' ? param.example : JSON.stringify(param.example, null, 2)}</pre></>}</dd>
      </div>)}</dl>}
      <details><summary>Try the unpaid call</summary><CopyText text={curlText(endpoint.url, endpoint.method)} /><p>Start with the endpoint&apos;s required parameters. A payment-gated endpoint should answer 402 with its current price; this example sends no payment.</p></details>
      <details><summary>Payment wallets and protocol</summary><PaymentOptions options={verification.options ?? endpoint.options} copy /><p className={styles.cellNote}>Payment schemes: {[...new Set((verification.options ?? endpoint.options).map(option => option.scheme))].join(', ') || 'Not listed'}</p></details>
      {endpoint.usage.calls30d != null && endpoint.usage.payers30d != null ? <p className={styles.cellNote}>{count(endpoint.usage.calls30d)} calls and {count(endpoint.usage.payers30d)} payers in 30 days</p> : endpoint.usage.calls30d != null ? <p className={styles.cellNote}>{count(endpoint.usage.calls30d)} calls in 30 days</p> : endpoint.usage.payers30d != null ? <p className={styles.cellNote}>{count(endpoint.usage.payers30d)} payers in 30 days</p> : null}
    </div>
  </details>
}
export function EndpointList({ endpoints, serviceId }: { endpoints: PaidEndpoint[]; serviceId: string }) {
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(20)
  const normalized = query.trim().toLowerCase()
  const matches = normalized ? endpoints.filter(endpoint => `${endpoint.method} ${endpoint.url} ${endpoint.description}`.toLowerCase().includes(normalized)) : endpoints
  return <>
    {endpoints.length > 5 && <div className={styles.endpointSearch}><label><span className={styles.srOnly}>Search available endpoints</span><input type="search" aria-label="Search available endpoints" placeholder="Find an endpoint by path, method, or task…" value={query} onChange={event => { setQuery(event.target.value); setShown(20) }} /></label><p role="status" className={styles.cellNote}>{count(matches.length)} matching endpoints</p></div>}
    {matches.slice(0, shown).map(endpoint => <EndpointCard key={endpoint.id} endpoint={endpoint} serviceId={serviceId} />)}
    {!matches.length && <p className="notice">{endpoints.length ? 'No endpoints match this search.' : 'No endpoints are listed.'}</p>}
    {matches.length > shown && <button type="button" className="btn btn-ghost" onClick={() => setShown(value => value + 20)}>Show more endpoints ({count(matches.length - shown)} remaining)</button>}
  </>
}
export function DetailContent({ data }: { data: ServiceAnswer }) {
  const { service, endpoints, payTo, endpointsShown } = data
  const href = domainHref(service.domain)
  const declared = service.source === 'bsc' && !service.confirmed
  return <>
    <header className={styles.detailHeader}>
      <div className={styles.identity}><ServiceImage name={service.name} image={service.image} /><div><p className={styles.eyebrow}>{categoryLabel(service.category)}</p><h1>{service.name}</h1></div></div>
      <p className={styles.detailDescription}>{service.description || 'Explore available API endpoints, prices, and payment options.'}</p>
      <div className={styles.detailLinks}>{href ? <a href={href} target="_blank" rel="noreferrer nofollow">{service.domain} ↗</a> : <span>{service.domain}</span>}{service.source === 'bsc' && service.agentId && <Link href={`/agent/${encodeURIComponent(service.agentId)}`}>Registered agent #{service.agentId}</Link>}</div>
      <div className={styles.badges}>{service.tags.slice(0, 6).map(tag => <span key={tag} className="pill">{tag}</span>)}</div>
    </header>
    <section className={styles.overview} aria-label="Service overview">
      <div><span className={styles.overviewLabel}>Price per call</span><strong className={styles.price}>{declared ? 'Not confirmed' : priceLabel(service)}</strong><span className={styles.cellNote}>See each endpoint for payment options</span></div>
      <div><span className={styles.overviewLabel}>Payment network</span><strong>{networkList(service.networks)}</strong><span className={styles.cellNote}>Paid from your x402 wallet</span></div>
      <div><span className={styles.overviewLabel}>Live verification</span><strong className={service.verified > 0 ? styles.verified : ''}>{service.verified > 0 ? `${count(service.verified)} of ${count(service.endpointCount)} endpoints` : 'No verified endpoints'}</strong><span className={styles.cellNote}>{service.lastChecked ? <>Last checked <time dateTime={service.lastChecked}>{timeAgo(service.lastChecked)}</time></> : 'No live check yet'}</span></div>
    </section>
    {declared && <p className="notice">Declares x402 · not confirmed. No endpoint has returned a confirmed payment demand.</p>}
    <section className={styles.section} aria-labelledby="endpoints-heading">
      <div className={styles.resultsHeading}><div><h2 id="endpoints-heading">Available endpoints</h2><p className={styles.cellNote}>{endpointsShown < service.endpointCount ? `Showing the ${count(endpointsShown)} most used of ${count(service.endpointCount)}.` : `${count(endpointsShown)} of ${count(service.endpointCount)} endpoints`}</p></div>{service.source === 'bsc' && service.agentId && <Link className="btn" href={`/contract?agent=${encodeURIComponent(service.agentId)}`}>Contract this agent</Link>}</div>
      <p className={styles.endpointIntro}>Choose an endpoint to see its parameters, inspect payment options, and check it live.</p>
      <EndpointList endpoints={endpoints} serviceId={service.id} />
    </section>
    <aside className={styles.integrationNote}><strong>Ready to call?</strong><p>Use the endpoint URL and required parameters in an x402-compatible client. Review the payment demand before signing with your wallet. Open Agent does not make payments for you.</p></aside>
    <details className={styles.providerDisclosure}><summary>Provider, payment wallets, and source</summary><Payees payTo={payTo} /><p className={styles.cellNote}>{service.source === 'bsc' ? 'Source: registered ERC-8004 agent on BNB Chain.' : 'Source: public x402 discovery list via the Coinbase Developer Platform facilitator.'}</p></details>
  </>
}
export function ServiceDetail({ id }: { id: string }) {
  const { data, error, status, retry } = useRemote<ServiceAnswer>(`/api/x402/services/${encodeURIComponent(id)}`)
  return <div className={styles.root}>
    <Link className={styles.back} href="/marketplace2">← All API services</Link>
    {error ? <Failure error={status === 404 ? 'This service is not in the catalogue.' : error} onRetry={status === 404 ? undefined : retry} /> : data ? <DetailContent key={id} data={data} /> : <Loading label="Loading service…" />}
  </div>
}
