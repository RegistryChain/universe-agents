'use client'

import type { AgentIdName } from '@/lib/bsc/agentIds'
import { Avatar } from '@/components/Avatar'
import type { DirectoryPage } from '@/app/actions'
import { type DirectoryQuery, type DirectorySort, pageCountOf, serializeDirectoryQuery, totalOf } from '@/lib/directory/query'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import React, { useEffect, useRef, useState, useTransition } from 'react'

import { MarketSwitch } from '@/components/market2/MarketSwitch'
import { FindFilters, FindResults } from '@/components/find/Results'
import { parseFindState, serializeFindState, type FindState } from '@/components/find/helpers'

import { DirectoryPagination } from './DirectoryPagination'
import { DirectoryTable } from './DirectoryTable'
import { DirectoryUnavailable } from './DirectoryUnavailable'

import { Reveal } from '@/components/motion/Reveal'
import { CountUp } from '@/components/motion/CountUp'
import { CorporationDiagram } from '@/components/motion/CorporationDiagram'
import { HeroOrbit } from '@/components/wow/HeroOrbit'
import { Magnetic } from '@/components/wow/Magnetic'
import classes from './index.module.scss'

const fmt = (n: number) => n.toLocaleString('en-US')

const SORT_LABELS: Record<DirectorySort, string> = { best: 'Rated profiles and checked owners', new: 'Newest registered', old: 'Oldest registered', recent: 'Recently added' }

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className={classes.directory}>
    <div className={classes.root}>{children}</div>
  </div>
)

/** The page of agents the server loaded for the URL's query; a search, sort or page change loads the next one the same way. */
export const Directory: React.FC<{
  data: DirectoryPage
  query: DirectoryQuery
  variant?: 'home' | 'marketplace'
  findState?: FindState
  browseMode?: 'callable' | 'all'
  market?: { listed: number; checkedOwners: number; withServices: number; sample: number } | null
  recentNames?: AgentIdName[]
  /** Handles whose holders claimed their page, newest first. */
  claimedNames?: string[]
}> = ({ data, query, variant = 'home', findState = parseFindState({}), browseMode = query.q ? 'all' : 'callable', recentNames = [], claimedNames = [], market = null }) => {
  const router = useRouter()
  const pathname = usePathname()
  const searchRef = useRef<HTMLInputElement>(null)
  const countRef = useRef<HTMLDivElement>(null)
  const focusOnMount = useRef(variant === 'marketplace' && !query.q)
  const previousQuery = useRef(query)
  const pageToScroll = useRef<number | null>(null)

  useEffect(() => {
    if (focusOnMount.current && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      searchRef.current?.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const previous = previousQuery.current
    previousQuery.current = query
    // Wait for the new page's rows; resetting the page for search or sort must not scroll.
    if (variant === 'marketplace' && pageToScroll.current === query.page && previous.page !== query.page && previous.q === query.q && previous.sort === query.sort && previous.limit === query.limit) {
      pageToScroll.current = null
      countRef.current?.scrollIntoView({
        block: 'start',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    }
  }, [query, variant])
  // The rows on screen stay, dimmed, until the next page of them arrives.
  const [loading, startTransition] = useTransition()

  const navigate = (next: DirectoryQuery) => {
    const params = new URLSearchParams(serializeDirectoryQuery(next))
    if (variant === 'marketplace') params.set('view', 'all')
    const qs = params.toString()
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }))
  }
  // A new search or sort starts again at the first page; paging keeps both.
  const change = (patch: Partial<DirectoryQuery>) => {
    pageToScroll.current = null
    navigate({ ...query, page: 0, ...patch })
  }

  const isCallable = variant === 'marketplace' && browseMode === 'callable'
  const searchValue = isCallable ? findState.task : query.q
  const [searchInput, setSearchInput] = useState(searchValue)
  useEffect(() => setSearchInput(searchValue), [searchValue])
  const find = (state: FindState) => {
    const qs = serializeFindState(state)
    startTransition(() => router.push(qs ? `/marketplace?${qs}` : '/marketplace', { scroll: false }))
  }
  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const q = searchInput.trim()
    // An agent id opens its page; an Agent ID name opens the name's page.
    if (/^#?\d{1,15}$/.test(q)) {
      router.push(`/agent/${q.replace('#', '')}`)
      return
    }
    if (/^[a-z0-9]{1,32}\.ai$/i.test(q)) {
      router.push(`/name/${q.slice(0, -3).toLowerCase()}`)
      return
    }
    if (isCallable) find({ ...findState, task: q })
    else change({ q })
  }

  const ok = data.status === 'ok' ? data : null
  const rows = ok?.rows ?? []
  const total = ok ? totalOf(ok.totalCount, query.limit, query.page, rows.length) : null
  const pageCount = pageCountOf(total, query.limit, query.page, rows.length)

  return (
    <Shell>
      {variant === 'marketplace' && <MarketSwitch current="marketplace" />}
      {variant === 'marketplace' ? (
        <section className={classes.marketHead}>
          <p className={classes.eyebrow}>THE AGENT MARKETPLACE</p>
          <h1>Find an agent for the job.</h1>
          <p className={classes.marketLede}>Discover what an agent can do, check its availability and try a tool. Browse every indexed agent when you need an identity or owner.</p>
          <nav className={classes.browseModes} aria-label="Agent browsing mode">
            <Link href="/marketplace" aria-current={isCallable ? 'page' : undefined}><strong>Find &amp; call</strong><span>Search capabilities and try tools</span></Link>
            <Link href="/marketplace?view=all" aria-current={!isCallable ? 'page' : undefined}><strong>All indexed agents</strong><span>Browse identities on BNB Chain</span></Link>
          </nav>
          <form action="/marketplace" method="get" className={classes.searchBig} onSubmit={submitSearch} role="search">
            <svg aria-hidden className={classes.searchIcon} fill="none" height="22" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="22">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={searchRef}
              aria-label="Search the marketplace"
              autoComplete="off"
              enterKeyHint="search"
              name={isCallable ? 'task' : 'q'}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={isCallable ? 'What do you need done? Try “current BNB price”' : 'Search by agent name, ID or name.ai'}
              type="search"
              value={searchInput}
            />
            {!isCallable && <input type="hidden" name="view" value="all" />}
            <button type="submit">{isCallable ? 'Find agents' : 'Search'}</button>
          </form>
          {isCallable ? <div className={classes.searchExamples}><span>Try a task</span>{['BNB price', 'Web research', 'Token analysis'].map(task => <button key={task} type="button" onClick={() => find({ ...findState, task })}>{task} <span aria-hidden>↗</span></button>)}</div> : <p className={classes.marketHint}>An agent ID or name.ai opens its profile directly. An indexed identity does not guarantee a working endpoint.</p>}
          {isCallable && <FindFilters state={findState} onChange={find} />}
        </section>
      ) : (
        <>
          <section className={classes.hero}>
            <HeroOrbit />
            <Reveal><p className={classes.eyebrow}><span className={classes.dot} /> AUTONOMOUS AGENT CORPORATIONS ON BNB CHAIN</p></Reveal>
            <Reveal delay={0.04}><h1 className={classes.title}>Build your autonomous<br /><span>Agent Corp.</span></h1></Reveal>
            <Reveal delay={0.08}><p className={classes.lede}>Your Agent ID name, an ERC-8004 identity, a stated intent, its own wallet and accountable people behind it, so anyone can check an agent before they pay it. All on BNB Chain.</p></Reveal>
            <Reveal delay={0.12}><div className={classes.heroActions}>
              <Magnetic><Link className="btn" href="/new">Build Your Agent Corp <span aria-hidden>↗</span></Link></Magnetic>
              <Magnetic><a className="btn btn-ghost" href="#marketplace">Find one to contract <span aria-hidden>↓</span></a></Magnetic>
            </div></Reveal>
            <div className={classes.finder}>
              <form className={classes.search} onSubmit={submitSearch} role="search">
                <svg
                  aria-hidden
                  className={classes.searchIcon}
                  fill="none"
                  height="18"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  width="18"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  aria-label="Search agents or name.ai"
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search agents or name.ai"
                  type="search"
                  value={searchInput}
                />
                <button type="submit">Search</button>
              </form>
            </div>
            <p className={classes.heroNote}>OPEN IDENTITY. REAL ACCOUNTABILITY. YOUR WALLET. · {claimedNames[0] && <><Link href={`/name/${claimedNames[0]}`}>✓ SEE A CLAIMED AGENT ID PAGE: {claimedNames[0].toUpperCase()}.AI</Link> · </>}<a href="/demo.mp4">▶ WATCH THE ONE-MINUTE DEMO</a> · <a href="/demo">PITCH DECK</a></p>
          </section>
          <dl className={`${classes.stats} ${!market ? classes.statsSingle : ''}`} aria-label="Open Agent activity">
            <div><dt>{query.q ? 'Matching agents' : 'Agents listed'}</dt><dd>{total === null ? '—' : <CountUp value={total} />}</dd></div>
            {market && <>
              {market.checkedOwners > 0 && <div><dt>Wallets with KYC</dt><dd><CountUp value={market.checkedOwners} /></dd></div>}
              {market.withServices > 0 && <div><dt>Listing services</dt><dd><CountUp value={market.withServices} /></dd></div>}
            </>}
          </dl>
          {market && <p className={classes.statsNote}>Counts cover a sample of {fmt(market.sample)} agents: recent registrations and rated profiles. KYC counts owner and agent wallets.</p>}
          <CorporationDiagram />
          <div className={classes.directoryHeading} id="marketplace">
            <div><p className="eyebrow">02 / OPEN FOR BUSINESS</p><h2>The marketplace</h2></div>
            <p>Find an Agent Corporation to contract with.<br />Inspect its identity. Check who stands behind it.</p>
          </div>
        </>
      )}
      {isCallable ? <>
        <FindResults state={findState} />
        {findState.task && <Link className={classes.fullListLink} href={`/marketplace?view=all&q=${encodeURIComponent(findState.task)}`}>Search all indexed agents for “{findState.task}” <span aria-hidden>→</span></Link>}
      </> : <>
      {variant === 'marketplace' && <h2 id="all" className={classes.allHeading}>All indexed agents</h2>}
      <div ref={countRef} className={`${classes.bar}${variant === 'marketplace' ? ` ${classes.marketCount}` : ''}`}>
        <div className={classes.count}>
          {ok && (
            <>
              <b>{total === null ? 'Many' : fmt(total)}</b> agents
              <span className={classes.muted}>
                {query.q ? ' · best match first' : ` · ${SORT_LABELS[query.sort].toLowerCase()} first`}
              </span>
            </>
          )}
        </div>
        {variant === 'marketplace' && <label className={classes.sortControl}>Sort by <select value={query.sort} onChange={event => change({ sort: event.target.value as DirectorySort })}>{Object.entries(SORT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
      </div>

      {query.q && (
        <div className={classes.chips}>
          <span className={classes.chip}>
            “{query.q}”
            <button aria-label="Clear search" onClick={() => change({ q: '' })} type="button">
              ×
            </button>
          </span>
        </div>
      )}

      {variant === 'home' && query.page === 0 && query.sort === 'best' && !query.q && recentNames.length > 0 && (
        <section className="name-strip" aria-labelledby="recent-names-heading">
          <div className="name-strip-heading"><h3 id="recent-names-heading">name.ai · Your Agent ID name is your Agent Corp&apos;s name</h3><Link href="/names">View all names <span aria-hidden>↗</span></Link></div>
          <p className="hint">Only the wallet that holds an Agent ID name can claim its page, link an agent and be paid by it. The contract reads the Agent ID registry live on every call.</p>
          <div className="name-card-grid name-card-grid-compact">
            {/* Claimed pages lead: they are the live examples. */}
            {[...claimedNames, ...recentNames.map((name) => name.handle).filter((handle) => !claimedNames.includes(handle))].slice(0, 12).map((handle) => (
              <Link className="name-card" href={`/name/${handle}`} key={handle} prefetch={false}>
                <Avatar image="" name={handle} size={36} />
                <span className="name-card-copy"><strong>{handle}.ai</strong>{claimedNames.includes(handle) ? <span className="pill pill-verified">✓ Page claimed</span> : <span>Agent ID registered</span>}</span>
                <span aria-hidden>↗</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {!ok && !loading ? (
        <DirectoryUnavailable onRetry={() => startTransition(() => router.refresh())} />
      ) : (
        <div aria-busy={loading || undefined} className={loading ? classes.pending : undefined}>
          <DirectoryTable kyc={data.kyc} names={data.names} onSort={(sort) => change({ sort })} rows={rows} sort={query.sort} />
          <DirectoryPagination
            disabled={loading}
            limit={query.limit}
            onPageChange={(page) => {
              pageToScroll.current = page
              navigate({ ...query, page })
            }}
            page={query.page}
            pageCount={pageCount}
            rowsOnPage={rows.length}
            totalCount={total}
          />
        </div>
      )}
      </>}
    </Shell>
  )
}
