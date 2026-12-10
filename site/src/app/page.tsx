import { Suspense } from 'react'
import { redirect } from 'next/navigation'

import { loadDirectory, loadMarket } from '@/app/actions'
import { Directory } from '@/components/directory/Directory'
import { HomeSections } from '@/components/directory/HomeSections'
import { KycWall } from '@/components/wow/KycWall'
import { Leaders } from '@/components/wow/Leaders'
import { Activity, StatTiles } from '@/components/NameStats'
import { recentAgentIds } from '@/lib/bsc/agentIds'
import { claimedNames, scanLogs } from '@/lib/bsc/logs'
import { stats } from '@/lib/bsc/stats'
import { parseDirectoryQuery } from '@/lib/directory/query'

import { read } from './read'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

// The page of corporations comes with the HTML, so the rows do not wait for the scripts to load and run.
export default async function Home({ searchParams }: Props) {
  if (process.env.OPENAGENT_V2 === '1') redirect('/marketplace')
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]))
  const query = parseDirectoryQuery(raw)
  // The contract's own counters and the marketplace sample, beside the list; a failed read leaves that number out
  // rather than failing the page.
  const [data, counters, sample, recentNames, claimed] = await Promise.all([
    loadDirectory(raw).catch(() => ({ kyc: [], names: {}, status: 'unavailable' as const })),
    read(stats),
    loadMarket().catch(() => null),
    query.page === 0 && query.sort === 'best' && !query.q
      ? recentAgentIds().then((names) => names.slice(0, 12)).catch(() => [])
      : Promise.resolve([]),
    // Pages their holders claimed: the live examples. The same cached log scan the counters use.
    read(async (deps) => claimedNames(await scanLogs(deps))),
  ])
  const claimedHandles = claimed.ok ? claimed.data.map((name) => name.handle) : []
  const listed = data.status === 'ok' ? data.totalCount : null
  const market = sample && listed !== null ? { ...sample, listed } : null
  return (
    <>
      <Directory claimedNames={claimedHandles} data={data} market={market} query={query} recentNames={recentNames} />
      {/* The wall reads the chain; the page above must not wait for it. */}
      <Suspense fallback={null}><KycWall /></Suspense>
      <Leaders />
      <details className="home-activity">
        <summary>On-chain activity</summary>
        <div className="home-activity-content">
          <p className="eyebrow">OPEN DATA / ON-CHAIN ACTIVITY</p>
          <h2>Live on BNB Chain.</h2>
          <p className="muted">Agent Corporation name-page activity, read directly from the OpenAgenting contract. These counters record claims and payments, not a measure of reputation.</p>
          {counters.ok ? <><StatTiles s={counters.data} /><h3>Recent activity</h3><Activity recent={counters.data.recent} /></> : <p className="notice">{counters.message}</p>}
        </div>
      </details>
      <HomeSections />
    </>
  )
}
