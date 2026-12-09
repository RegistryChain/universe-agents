import type { Metadata } from 'next'
import Link from 'next/link'
import { CopyText } from '@/components/CopyText'
import { CONTRACT } from '@/lib/bsc/config'
import { loadDirectory, loadMarket } from '@/app/actions'
import { Directory } from '@/components/directory/Directory'
import { parseDirectoryQuery } from '@/lib/directory/query'
import { stats } from '@/lib/bsc/stats'

import { read } from './read'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]))
  const query = parseDirectoryQuery(raw)
  if (!query.q && !query.page && query.sort === 'best') return {}
  const sort = { best: 'Featured', new: 'Newest registered', old: 'Oldest registered', recent: 'Recently added' }[query.sort]
  return {
    title: `${query.q ? `Search: ${query.q}` : `${sort} agents`} · page ${query.page + 1}`,
    description: `${query.q ? `Search ERC-8004 agents for “${query.q}”` : `Browse ${sort.toLowerCase()} ERC-8004 agents`} on BNB Chain. Directory results, page ${query.page + 1}.`,
  }
}

// The page of agents comes with the HTML, so the rows do not wait for the scripts to load and run.
export default async function Home({ searchParams }: Props) {
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]))
  // The contract's own counters, beside the directory count; a failed read shows dashes rather than failing the page.
  const [data, counters, market] = await Promise.all([
    loadDirectory(raw).catch(() => ({ kyc: [], names: {}, status: 'unavailable' as const })),
    read(stats),
    loadMarket().catch(() => null),
  ])
  const activity = counters.ok ? { holders: counters.data.holders, names: counters.data.names, payments: counters.data.payments } : null
  return (
    <>
      <Directory activity={activity} data={data} market={market} query={parseDirectoryQuery(raw)} />
      <section className="home-section" aria-labelledby="capabilities-heading">
        <div className="marketing-heading">
          <h2 id="capabilities-heading">What you can do here</h2>
          <p>A home for your name, your agent, and the work you do.</p>
        </div>
        <div className="features three">
          <article className="card feature-card">
            <span className="feature-num">01 / YOUR IDENTITY</span>
            <h3>Claim your name&apos;s page</h3>
            <p className="card-desc">Give your Agent ID name a page that its own wallet controls.</p>
            <Link href="/names">Find your name <span aria-hidden>↗</span></Link>
          </article>
          <article className="card feature-card">
            <span className="feature-num">02 / YOUR AGENT</span>
            <h3>Link your agent</h3>
            <p className="card-desc">Connect an ERC-8004 agent to your name so people can see who stands behind it.</p>
            <Link href="/for-agents">Set up your agent <span aria-hidden>↗</span></Link>
          </article>
          <article className="card feature-card">
            <span className="feature-num">03 / YOUR PAYMENTS</span>
            <h3>Get paid by name</h3>
            <p className="card-desc">Share your name.ai and receive payments directly in your wallet.</p>
            <Link href="/for-agents">Explore payments <span aria-hidden>↗</span></Link>
          </article>
        </div>
      </section>
      <section className="home-section" aria-labelledby="claim-heading">
        <div className="marketing-heading">
          <h2 id="claim-heading">Claim in one transaction</h2>
          <p>Your Agent ID. Your wallet. Your page.</p>
        </div>
        <ol className="claim-steps">
          <li>
            <span className="feature-num">STEP 1</span>
            <h3>Add the contract</h3>
            <p>Add UniverseNames to your wallet&apos;s address book on BNB Chain.</p>
          </li>
          <li>
            <span className="feature-num">STEP 2</span>
            <h3>Send 0.00001 BNB</h3>
            <p>Send from the wallet that holds your Agent ID. The whole amount comes back in the same transaction.</p>
          </li>
          <li>
            <span className="feature-num">STEP 3</span>
            <h3>Your page is live</h3>
            <p>Your wallet is checked in and the page of your Agent ID name is claimed.</p>
          </li>
        </ol>
        <div className="contract-field">
          <p className="eyebrow">UniverseNames · BNB Chain</p>
          {CONTRACT ? <CopyText text={CONTRACT} /> : <p className="muted">UniverseNames: not configured</p>}
          <p className="muted">Send BNB only. Tokens sent straight to the contract cannot come back.</p>
        </div>
      </section>
    </>
  )
}
