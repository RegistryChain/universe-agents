import type { Metadata } from 'next'
import Link from 'next/link'

import { BscScanLink } from '@/components/BscScan'
import { Activity, StatTiles } from '@/components/NameStats'
import { stats } from '@/lib/bsc/stats'

import { read } from '../read'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Stats',
  description: 'Live counters and recent activity of Agent ID name pages on BNB Chain.',
}

export default async function StatsPage() {
  const out = await read(stats)
  return (
    <>
      <p className="eyebrow">OPEN DATA / ON-CHAIN ACTIVITY</p>
      <h1>Live on BNB Chain.</h1>
      <p className="lede">
        Agent Corporation name-page activity, read directly from the UniverseNames contract. These counters record claims and payments, not a measure of reputation. Claimed pages and recent Agent ID names are listed on <Link href="/names">Names</Link>.
      </p>
      {!out.ok ? (
        <p className="notice">{out.message}</p>
      ) : (
        <>
          <StatTiles s={out.data} />
          <h2>Recent activity</h2>
          <Activity recent={out.data.recent} />
          <p className="hint" style={{ marginTop: 20 }}>
            Contract: <BscScanLink kind="address" value={out.data.contract} />
          </p>
        </>
      )}
    </>
  )
}
