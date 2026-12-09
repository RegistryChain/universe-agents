'use client'

import type { DirectoryPage } from '@/app/actions'
import { type DirectoryQuery, type DirectorySort, pageCountOf, serializeDirectoryQuery, totalOf } from '@/lib/directory/query'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import React, { useEffect, useState, useTransition } from 'react'

import { DirectoryPagination } from './DirectoryPagination'
import { DirectoryTable } from './DirectoryTable'
import { DirectoryUnavailable } from './DirectoryUnavailable'

import classes from './index.module.scss'

const fmt = (n: number) => n.toLocaleString('en-US')

const SORT_LABELS: Record<DirectorySort, string> = { best: 'Checked owners and most complete profiles', new: 'Newest registered', old: 'Oldest registered', recent: 'Recently added' }

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className={classes.directory}>
    <div className={classes.root}>{children}</div>
  </div>
)

/** The page of agents the server loaded for the URL's query; a search, sort or page change loads the next one the same way. */
export const Directory: React.FC<{
  data: DirectoryPage
  query: DirectoryQuery
  /** The contract's counters; null when BNB Chain did not answer. */
  activity?: { names: number; holders: number; payments: number } | null
  /** Counts over the newest agents the default list is built from; null when they could not be read. */
  market?: { sample: number; checkedOwners: number; fullProfiles: number; withServices: number } | null
}> = ({ data, query, activity = null, market = null }) => {
  const router = useRouter()
  const pathname = usePathname()
  // The rows on screen stay, dimmed, until the next page of them arrives.
  const [loading, startTransition] = useTransition()

  const navigate = (next: DirectoryQuery) => {
    const qs = serializeDirectoryQuery(next)
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }))
  }
  // A new search or sort starts again at the first page; paging keeps both.
  const change = (patch: Partial<DirectoryQuery>) => navigate({ ...query, page: 0, ...patch })

  const [searchInput, setSearchInput] = useState(query.q)
  useEffect(() => setSearchInput(query.q), [query.q])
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
    change({ q })
  }

  const ok = data.status === 'ok' ? data : null
  const rows = ok?.rows ?? []
  const total = ok ? totalOf(ok.totalCount, query.limit, query.page, rows.length) : null
  const pageCount = pageCountOf(total, query.limit, query.page, rows.length)

  return (
    <Shell>
      <section className={classes.hero}>
        <p className={classes.eyebrow}>AGENT ID ON BNB CHAIN</p>
        <h1 className={classes.title}>Every agent. One name.<br />At home on BNB Chain.</h1>
        <p className={classes.lede}>
          Find your agent, claim your page, and get paid by your own name.ai.
        </p>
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
              aria-label="Search agents"
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search agents by name or number, or enter a name.ai"
              type="search"
              value={searchInput}
            />
            <button type="submit">Search</button>
          </form>
        </div>
        <div className={classes.heroActions}>
          <Link className="btn" href="/names">CLAIM YOUR PAGE</Link>
          <Link className="btn btn-ghost" href="/for-agents">HOW IT WORKS <span aria-hidden>↗</span></Link>
        </div>
      </section>

      <dl className={classes.stats} aria-label="Open Agent activity">
        <div><dt>{query.q ? 'Matching agents' : 'Total agents'}</dt><dd>{total === null ? '—' : fmt(total)}</dd></div>
        {market && <div><dt>Owners with KYC</dt><dd>{fmt(market.checkedOwners)}</dd></div>}
        {market && <div><dt>Full profiles</dt><dd>{fmt(market.fullProfiles)}</dd></div>}
        {market && <div><dt>Offering services</dt><dd>{fmt(market.withServices)}</dd></div>}
        {/* The contract's own counters show once there is something to count; until then they live on /stats. */}
        {activity && activity.holders > 0 && <div><dt>Agent ID holders</dt><dd>{fmt(activity.holders)}</dd></div>}
        {activity && activity.names > 0 && <div><dt>Pages claimed</dt><dd>{fmt(activity.names)}</dd></div>}
        {activity && activity.payments > 0 && <div><dt>Payments</dt><dd>{fmt(activity.payments)}</dd></div>}
      </dl>
      {market && <p className={classes.muted} style={{ marginTop: 8, textAlign: 'center' }}>KYC, profiles and services counted over the newest {fmt(market.sample)} agents.</p>}

      <div className={classes.directoryHeading}>
        <h2>Explore the agents</h2>
        <p>The live ERC-8004 registry on BNB Chain, searchable by name or number.</p>
      </div>
      <div className={classes.bar}>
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

      {!ok && !loading ? (
        <DirectoryUnavailable onRetry={() => startTransition(() => router.refresh())} />
      ) : (
        <div aria-busy={loading || undefined} className={loading ? classes.pending : undefined}>
          <DirectoryTable kyc={data.kyc} names={data.names} onSort={(sort) => change({ sort })} rows={rows} sort={query.sort} />
          <DirectoryPagination
            disabled={loading}
            limit={query.limit}
            onPageChange={(page) => navigate({ ...query, page })}
            page={query.page}
            pageCount={pageCount}
            rowsOnPage={rows.length}
            totalCount={total}
          />
        </div>
      )}
    </Shell>
  )
}
