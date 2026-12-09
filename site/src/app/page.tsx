import { loadDirectory, loadMarket } from '@/app/actions'
import { Directory } from '@/components/directory/Directory'
import { HomeSections } from '@/components/directory/HomeSections'
import { stats } from '@/lib/bsc/stats'
import { parseDirectoryQuery } from '@/lib/directory/query'

import { read } from './read'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

// The page of corporations comes with the HTML, so the rows do not wait for the scripts to load and run.
export default async function Home({ searchParams }: Props) {
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]))
  // The contract's own counters and the marketplace sample, beside the list; a failed read leaves that number out
  // rather than failing the page.
  const [data, counters, sample] = await Promise.all([
    loadDirectory(raw).catch(() => ({ kyc: [], names: {}, status: 'unavailable' as const })),
    read(stats),
    loadMarket().catch(() => null),
  ])
  const activity = counters.ok ? { holders: counters.data.holders, names: counters.data.names, payments: counters.data.payments } : null
  const listed = data.status === 'ok' ? data.totalCount : null
  const market = sample && listed !== null ? { ...sample, listed } : null
  return (
    <>
      <Directory activity={activity} data={data} market={market} query={parseDirectoryQuery(raw)} />
      <HomeSections />
    </>
  )
}
