'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { RANKING_RULE } from '@/lib/x402/ranking'
import type { PaidService, ServicesAnswer } from '@/lib/x402/types'
import { MAX_PAGE_INDEX } from '@/lib/directory/query'
import { DirectoryPagination } from '@/components/directory/DirectoryPagination'
import { count, networkList, networkName, PAGE_SIZE, priceLabel, serializeMarketState, servicesUrl, sorts, timeAgo, type MarketState } from './helpers'
import { EndpointCheck } from './EndpointCheck'
import { MarketSwitch } from './MarketSwitch'
import { Failure, Loading, ServiceImage } from './Shared'
import { useRemote } from './useRemote'
import styles from './market2.module.scss'

type Stats = { [K in keyof ServicesAnswer['stats']]: ServicesAnswer['stats'][K] | null }
export function StatTiles({ stats }: { stats?: Stats }) {
  return <><dl className={styles.stats}>{([
    ['services', 'Services listed'], ['endpoints', 'Endpoints priced'], ['verified', 'Endpoints verified live'], ['acceptBnb', 'Accept payment on BNB Chain'],
  ] as const).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{count(stats?.[key])}</dd></div>)}</dl>
    <p className="hint">{count(stats?.agentCorpsConfirmed)} Agent Corporations with a confirmed price · {count(stats?.agentCorpsDeclared)} declare x402 without one.</p>
    <p className="hint">Catalogue read {stats?.indexedAt ? <time dateTime={stats.indexedAt}>{timeAgo(stats.indexedAt)}</time> : '—'}</p></>
}
export function ServiceRow({ service, rank }: { service: PaidService; rank: number }) {
  return <tr className={styles.serviceRow} role="row">
    <td role="cell" data-label="Rank" className={styles.rank}>{count(rank)}</td>
    <td role="cell" data-label="Service"><div className={styles.identity}>
      <ServiceImage name={service.name} image={service.image} />
      <div><Link className={styles.rowLink} href={`/marketplace2/${encodeURIComponent(service.id)}`} prefetch={false}>{service.name}</Link>
        <span className={styles.domain}>{service.domain}</span>
        <div className={styles.badges}>{service.source === 'bsc' && <span className="pill">Agent Corporation</span>}{service.verified > 0 && <span className="pill pill-verified">✓ Verified live</span>}{service.payToKyc && <span className="pill">KYC wallet</span>}</div>
      </div></div></td>
    <td role="cell" data-label="Category">{service.category}</td>
    <td role="cell" data-label="Endpoints">{count(service.endpointCount)}</td>
    <td role="cell" data-label="Price per call" className={styles.price}>{service.source === 'bsc' && !service.confirmed ? <span className="pill">Declares x402 · not confirmed</span> : priceLabel(service)}</td>
    <td role="cell" data-label="Networks">{networkList(service.networks)}</td>
    <td role="cell" data-label="Used">{service.calls30d == null ? '—' : `${count(service.calls30d)} calls in 30 days`}</td>
    <td role="cell" data-label="Last checked">{service.lastChecked ? <time dateTime={service.lastChecked}>{timeAgo(service.lastChecked)}</time> : 'Not checked'}</td>
  </tr>
}
export function EmptyResults() {
  return <p className="notice" role="status">No paid service matched. Try fewer words or clear a filter.</p>
}
export function Filters({ state, facets, rankingRule = RANKING_RULE, onChange }: { state: MarketState; facets?: ServicesAnswer['facets']; rankingRule?: string; onChange: (patch: Partial<MarketState>) => void }) {
  const categories = Object.entries(facets?.categories ?? {})
  const networks = Object.entries(facets?.networks ?? {}).sort(([a], [b]) => Number(networkName(b) === 'BNB Chain') - Number(networkName(a) === 'BNB Chain') || networkName(a).localeCompare(networkName(b)))
  return <><div className={styles.filters}>
    <label>Category<select value={state.category} onChange={e => onChange({ category: e.target.value })}>
      <option value="">All</option>{state.category && !categories.some(([key]) => key === state.category) && <option value={state.category}>{state.category}</option>}
      {categories.map(([key, value]) => <option key={key} value={key}>{key} ({count(value)})</option>)}
    </select></label>
    <label>Network<select value={state.network} onChange={e => onChange({ network: e.target.value })}>
      <option value="">All</option>{state.network && !networks.some(([key]) => key === state.network) && <option value={state.network}>{networkName(state.network)}</option>}
      {networks.map(([key, value]) => <option key={key} value={key}>{networkName(key)} ({count(value)})</option>)}
    </select></label>
    <label>Sort<select value={state.sort} onChange={e => onChange({ sort: e.target.value as MarketState['sort'] })}>{Object.entries(sorts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
  </div><div className={styles.chips}>{([['verified', 'Verified live'], ['bnb', 'Accepts BNB Chain'], ['kyc', 'Paid-to wallet has KYC'], ['declared', 'Declared, not confirmed']] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={state[key]} onClick={() => onChange({ [key]: !state[key] })}>{label}</button>)}
    <button type="button" aria-pressed={state.source === 'bsc'} onClick={() => onChange({ source: state.source === 'bsc' ? '' : 'bsc' })}>Agent Corporations only</button>
  </div><p className="hint">Featured order: {rankingRule}</p></>
}
function Search({ state, onSearch }: { state: MarketState; onSearch: (q: string) => void }) {
  const [q, setQ] = useState(state.q)
  const preserved = new URLSearchParams(serializeMarketState({ ...state, q: '', page: 0 }))
  return <form action="/marketplace2" method="get" role="search" className={styles.search} onSubmit={event => { event.preventDefault(); onSearch(q.trim()) }}>
    {[...preserved].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
    <input type="search" name="q" aria-label="Search paid services" placeholder="Search paid services. For example: token prices, web search, image" autoComplete="off" enterKeyHint="search" value={q} onChange={e => setQ(e.target.value)} />
    <button type="submit">Search</button>
  </form>
}
export function Catalogue({ state }: { state: MarketState }) {
  const router = useRouter()
  const { data, error, retry } = useRemote<ServicesAnswer>(servicesUrl(state))
  // shortcut: the shared pager assumes a registry cap; keep the exact total above until it supports uncapped totals.
  const pagerTotal = data && data.total <= (MAX_PAGE_INDEX + 1) * PAGE_SIZE ? data.total : null
  const navigate = (next: MarketState) => {
    const query = serializeMarketState(next)
    router.push(`/marketplace2${query ? `?${query}` : ''}`, { scroll: false })
  }
  const change = (patch: Partial<MarketState>) => navigate({ ...state, page: 0, ...patch })
  return <div className={styles.root}>
    <MarketSwitch current="marketplace2" />
    <header className={styles.heading}><p className="eyebrow">PAY PER CALL</p><h1>Paid services</h1>
      <p>APIs and agents that charge per request over x402. No account and no API key. The price comes from the service&apos;s own payment demand, and Open Agent checks it live.</p>
    </header>
    <StatTiles stats={data?.stats} />
    <Search key={state.q} state={state} onSearch={q => change({ q })} />
    <Filters state={state} facets={data?.facets} rankingRule={data?.rankingRule} onChange={change} />
    <section className={styles.results} aria-label="Paid services" aria-busy={!data && !error}>
      {error ? <Failure error={error} onRetry={retry} /> : !data ? <Loading /> : <>
        <p className={styles.count} role="status">{count(data.total)} services</p>
        {!data.services.length ? <EmptyResults /> : <table className={styles.services} role="table"><caption className={styles.srOnly}>Paid services, prices and live checks</caption>
          <thead role="rowgroup"><tr role="row">{['Rank', 'Service', 'Category', 'Endpoints', 'Price per call', 'Networks', 'Used', 'Last checked'].map(label => <th key={label} scope="col" role="columnheader">{label}</th>)}</tr></thead>
          <tbody role="rowgroup">{data.services.map((service, i) => <ServiceRow key={service.id} service={service} rank={state.page * PAGE_SIZE + i + 1} />)}</tbody>
        </table>}
        <DirectoryPagination page={state.page} pageCount={Math.max(1, Math.ceil(data.total / PAGE_SIZE))} limit={PAGE_SIZE} rowsOnPage={data.services.length} totalCount={pagerTotal} onPageChange={page => navigate({ ...state, page })} />
      </>}
    </section>
    <EndpointCheck />
    <section className={styles.section}><h2>How paying works</h2>
      <ol className={styles.steps}><li>Your agent calls the endpoint.</li><li>The service answers 402 with its price, the token, the network and the wallet to pay.</li><li>Your agent signs the payment with its own wallet and calls again.</li></ol>
      <p>Open Agent does not pay for you. Use an x402 client with your own wallet.</p>
    </section>
    <section className={styles.section}><h2>What the marks mean</h2><dl className={styles.legend}>
      <div><dt>Verified live</dt><dd>Open Agent asked the endpoint without paying and it answered with the payment demand the catalogue lists. It says nothing about the quality or safety of the service.</dd></div>
      <div><dt>KYC wallet</dt><dd>Every wallet this service is paid to holds a Binance KYC token on BNB Chain.</dd></div>
      <div><dt>Agent Corporation</dt><dd>An ERC-8004 agent on BNB Chain with a page here.</dd></div>
      <div><dt>Declared, not confirmed</dt><dd>An Agent Corporation whose registration says it takes x402 payments, but no endpoint answered with a payment demand when Open Agent asked.</dd></div>
    </dl><p>Prices are per call in US-dollar stablecoins, as asked by the service.</p></section>
    <p className="hint">Catalogue data comes from the public x402 discovery list served by the Coinbase Developer Platform facilitator. Open Agent is not affiliated with Coinbase or the x402 Foundation.</p>
  </div>
}
