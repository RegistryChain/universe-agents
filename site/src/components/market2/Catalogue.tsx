'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { RANKING_RULE } from '@/lib/x402/ranking'
import type { PaidService, ServicesAnswer } from '@/lib/x402/types'
import { MAX_PAGE_INDEX } from '@/lib/directory/query'
import { DirectoryPagination } from '@/components/directory/DirectoryPagination'
import { categoryLabel, count, networkList, networkName, PAGE_SIZE, priceLabel, serializeMarketState, servicesUrl, sorts, timeAgo, type MarketState } from './helpers'
import { EndpointCheck } from './EndpointCheck'
import { MarketSwitch } from './MarketSwitch'
import { Failure, Loading, ServiceImage } from './Shared'
import { useRemote } from './useRemote'
import styles from './market2.module.scss'

type Stats = { [K in keyof ServicesAnswer['stats']]: ServicesAnswer['stats'][K] | null }
export function StatTiles({ stats }: { stats?: Stats }) {
  return <dl className={styles.stats}>{([
    ['services', 'Services'], ['endpoints', 'Listed endpoints'], ['verified', 'Verified live endpoints'], ['acceptBnb', 'Services on BNB Chain'],
  ] as const).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{count(stats?.[key])}</dd></div>)}</dl>
}
export function ServiceRow({ service, rank }: { service: PaidService; rank: number }) {
  const declared = service.source === 'bsc' && !service.confirmed
  const variedPrice = service.priceMin !== null && service.priceMax !== null && service.priceMin !== service.priceMax
  return <tr className={styles.serviceRow} role="row">
    <td role="cell" data-label="Service"><div className={styles.identity}>
      <ServiceImage name={service.name} image={service.image} />
      <div className={styles.serviceInfo}>
        <div className={styles.serviceTitle}><span className={styles.rank} aria-label={`Rank ${rank}`}>{count(rank)}</span><Link className={styles.rowLink} href={`/marketplace2/${encodeURIComponent(service.id)}`} prefetch={false}>{service.name}</Link></div>
        <span className={styles.domain}>{service.domain}</span>
        <p className={styles.description}>{service.description || 'Explore this service’s available endpoints and payment options.'}</p>
        <div className={styles.rowMeta}><span>{categoryLabel(service.category)}</span><span>{count(service.endpointCount)} {service.endpointCount === 1 ? 'endpoint' : 'endpoints'}</span>{service.source === 'bsc' && <span>Registered agent</span>}</div>
      </div></div></td>
    <td role="cell" data-label="Price per call">{declared ? <span className={styles.unconfirmed}>Price not confirmed</span> : <><span className={styles.price}>{variedPrice && <small>From </small>}{priceLabel({ ...service, priceMax: service.priceMin })}</span><span className={styles.cellNote}>per call</span></>}</td>
    <td role="cell" data-label="Payment network"><span>{networkList(service.networks)}</span>{service.payToKyc && <span className={styles.cellNote}>KYC wallet</span>}</td>
    <td role="cell" data-label="Live status"><span className={`${styles.liveStatus} ${service.verified > 0 ? styles.verified : ''}`}><span aria-hidden="true" />{service.verified > 0 ? 'Verified live' : service.checked > 0 ? 'Not verified live' : 'Not checked'}</span>
      {service.verified > 0 && <span className={styles.cellNote}>{count(service.verified)} of {count(service.endpointCount)} endpoints</span>}
      <span className={styles.cellNote}>{service.lastChecked ? <time dateTime={service.lastChecked}>{timeAgo(service.lastChecked)}</time> : 'No live check yet'}</span>
      {declared && <span className={styles.cellNote}>Declares x402 · not confirmed</span>}
    </td>
  </tr>
}
export function EmptyResults() {
  return <div className={styles.empty} role="status"><strong>No services found</strong><p>Try a different search or remove a filter to see more services.</p></div>
}
export function Filters({ state, facets, rankingRule = RANKING_RULE, onChange }: { state: MarketState; facets?: ServicesAnswer['facets']; rankingRule?: string; onChange: (patch: Partial<MarketState>) => void }) {
  const categories = Object.entries(facets?.categories ?? {}).sort(([a], [b]) => a.localeCompare(b))
  if (state.category && !categories.some(([key]) => key === state.category)) categories.push([state.category, 0])
  const networks = Object.entries(facets?.networks ?? {}).sort(([a], [b]) => Number(networkName(b) === 'BNB Chain') - Number(networkName(a) === 'BNB Chain') || networkName(a).localeCompare(networkName(b)))
  const advancedCount = [state.bnb, state.kyc, state.declared, !!state.source].filter(Boolean).length
  const filtered = !!(state.q || state.category || state.network || state.verified || advancedCount)
  return <div className={styles.discoveryControls}>
    <nav className={styles.categories} aria-label="Service categories">
      <button type="button" aria-pressed={!state.category} onClick={() => onChange({ category: '' })}>All categories</button>
      {categories.map(([category, total]) => <button key={category} type="button" aria-pressed={state.category === category} onClick={() => onChange({ category })}>{categoryLabel(category)}<span>{count(total)}</span></button>)}
    </nav>
    <div className={styles.filters}>
      <label><span className={styles.srOnly}>Payment network</span><select aria-label="Payment network" value={state.network} onChange={e => onChange({ network: e.target.value })}>
        <option value="">All networks</option>{state.network && !networks.some(([key]) => key === state.network) && <option value={state.network}>{networkName(state.network)}</option>}
        {networks.map(([key, value]) => <option key={key} value={key}>{networkName(key)} ({count(value)})</option>)}
      </select></label>
      <label><span className={styles.srOnly}>Sort services</span><select aria-label="Sort services" value={state.sort} onChange={e => onChange({ sort: e.target.value as MarketState['sort'] })}>{Object.entries(sorts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <button className={styles.filterToggle} type="button" aria-pressed={state.verified} onClick={() => onChange({ verified: !state.verified })}><span aria-hidden="true">✓</span> Verified live</button>
      <details className={styles.moreFilters}><summary>More filters{advancedCount > 0 && <span className={styles.filterCount}>{advancedCount}</span>}</summary><div className={styles.advancedFilters}>
        <p>Payment and identity</p>
        {([['bnb', 'Accepts BNB Chain'], ['kyc', 'Payment wallet has KYC'], ['declared', 'Declared, not confirmed']] as const).map(([key, label]) => <label key={key}><input type="checkbox" checked={state[key]} onChange={() => onChange({ [key]: !state[key] })} />{label}</label>)}
        <label>Listing source<select value={state.source} onChange={e => onChange({ source: e.target.value as MarketState['source'] })}><option value="">All sources</option><option value="bazaar">x402 discovery</option><option value="bsc">Registered agents</option></select></label>
      </div></details>
      {filtered && <button className={styles.clearFilters} type="button" onClick={() => onChange({ q: '', category: '', network: '', verified: false, bnb: false, kyc: false, declared: false, source: '' })}>Clear filters</button>}
    </div>
    <details className={styles.rankingNote}><summary>How are services ranked?</summary><p>{rankingRule}</p><Link href="/ranking">See the ranking methodology →</Link></details>
  </div>
}
function Search({ state, onSearch }: { state: MarketState; onSearch: (q: string) => void }) {
  const [q, setQ] = useState(state.q)
  const preserved = new URLSearchParams(serializeMarketState({ ...state, q: '', page: 0 }))
  return <form action="/marketplace2" method="get" role="search" className={styles.search} onSubmit={event => { event.preventDefault(); onSearch(q.trim()) }}>
    {[...preserved].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
    <svg className={styles.searchIcon} width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.8" cy="10.8" r="7.3" stroke="currentColor" strokeWidth="1.7" /><path d="m16 16 5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
    <input type="search" name="q" aria-label="Search paid services" placeholder="Search APIs, services, or a task…" autoComplete="off" enterKeyHint="search" value={q} onChange={e => setQ(e.target.value)} />
    <button type="submit">Search</button>
  </form>
}
export function Catalogue({ state }: { state: MarketState }) {
  const router = useRouter()
  const { data, error, retry } = useRemote<ServicesAnswer>(servicesUrl(state))
  const pagerTotal = data && data.total <= (MAX_PAGE_INDEX + 1) * PAGE_SIZE ? data.total : null
  const navigate = (next: MarketState) => {
    const query = serializeMarketState(next)
    router.push(`/marketplace2${query ? `?${query}` : ''}`, { scroll: false })
  }
  const change = (patch: Partial<MarketState>) => navigate({ ...state, page: 0, ...patch })
  return <div className={styles.root}>
    <MarketSwitch current="marketplace2" />
    <header className={styles.heading}><p className={styles.eyebrow}>THE x402 MARKETPLACE</p><h1>Find the right API.<br className={styles.mobileBreak} /> Know the price.</h1>
      <p>Discover services your agent can call. Compare per-request prices, payment networks, and live endpoint checks.</p>
    </header>
    <Search key={state.q} state={state} onSearch={q => change({ q })} />
    <StatTiles stats={data?.stats} />
    <Filters state={state} facets={data?.facets} rankingRule={data?.rankingRule} onChange={change} />
    <section className={styles.results} aria-label="Paid services" aria-busy={!data && !error}>
      {error ? <Failure error={error} onRetry={retry} /> : !data ? <Loading /> : <>
        <div className={styles.resultsHeading}><h2>{state.category ? categoryLabel(state.category) : state.q ? 'Search results' : 'Explore services'}</h2><p className={styles.count} role="status">{count(data.total)} services{state.q && <> for “{state.q}”</>}</p></div>
        {!data.services.length ? <EmptyResults /> : <table className={styles.services} role="table"><caption className={styles.srOnly}>Paid services, prices and live checks</caption>
          <thead role="rowgroup"><tr role="row">{['Service', 'Price per call', 'Payment network', 'Live status'].map(label => <th key={label} scope="col" role="columnheader">{label}</th>)}</tr></thead>
          <tbody role="rowgroup">{data.services.map((service, i) => <ServiceRow key={service.id} service={service} rank={state.page * PAGE_SIZE + i + 1} />)}</tbody>
        </table>}
        <DirectoryPagination page={state.page} pageCount={Math.max(1, Math.ceil(data.total / PAGE_SIZE))} limit={PAGE_SIZE} rowsOnPage={data.services.length} totalCount={pagerTotal} onPageChange={page => navigate({ ...state, page })} />
      </>}
    </section>
    <div className={styles.helpGrid}>
      <details className={styles.helpDisclosure}><summary><span>How paying works<small>Call an API with your own wallet</small></span></summary><div className={styles.helpContent}>
        <ol className={styles.steps}><li>Your agent calls the endpoint.</li><li>The service answers 402 with its price, token, network, and payment wallet.</li><li>Your x402 client signs the payment with your wallet and calls again.</li></ol>
        <p>Open Agent does not pay for you. Review the service and use an x402-compatible client.</p>
      </div></details>
      <details className={styles.helpDisclosure}><summary><span>Understand the checks<small>What price and verification labels mean</small></span></summary><dl className={styles.legend}>
        <div><dt>Verified live</dt><dd>At least one endpoint returned the listed payment demand during its last check. This does not confirm service quality or a successful paid call.</dd></div>
        <div><dt>KYC wallet</dt><dd>Every listed payment wallet holds a Binance KYC token on BNB Chain.</dd></div>
        <div><dt>Declared, not confirmed</dt><dd>An agent declares x402 support, but no endpoint has returned a confirmed payment demand.</dd></div>
        <div><dt>Prices</dt><dd>Prices are per call in US-dollar stablecoins, as asked by the service. “From” is the lowest listed endpoint price; check the endpoint for all payment options.</dd></div>
      </dl></details>
      <details className={styles.helpDisclosure}><summary><span>Check an endpoint<small>Inspect a service without making a payment</small></span></summary><EndpointCheck /></details>
    </div>
    <footer className={styles.provenance}><p>Sources: public x402 discovery via the Coinbase Developer Platform facilitator and registered agents on BNB Chain. Open Agent is not affiliated with Coinbase or the x402 Foundation.</p>
      <p>Catalogue read {data?.stats.indexedAt ? <time dateTime={data.stats.indexedAt}>{timeAgo(data.stats.indexedAt)}</time> : '—'} · {count(data?.stats.agentCorpsConfirmed)} registered agents with confirmed prices · {count(data?.stats.agentCorpsDeclared)} declared only.</p>
    </footer>
  </div>
}
