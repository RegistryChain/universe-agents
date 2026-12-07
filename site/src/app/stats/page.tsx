import type { Metadata } from 'next'

import { BscScanLink } from '@/components/BscScan'
import { Activity, StatTiles } from '@/components/NameStats'
import { stats } from '@/lib/bsc/stats'

import { read } from '../read'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Stats · universe.eth',
  description: 'Live counters and recent activity of universe names on BNB Chain.',
}

export default async function StatsPage() {
  const out = await read(stats)
  return (
    <>
      <h1>Live on BNB Chain</h1>
      <p className="lede">Counters read from the UniverseNames contract, and its latest events.</p>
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
