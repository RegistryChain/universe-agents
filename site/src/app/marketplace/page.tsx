import type { Metadata } from 'next'

import { loadDirectory } from '@/app/actions'
import { Directory } from '@/components/directory/Directory'
import { parseFindState } from '@/components/find/helpers'
import { parseDirectoryQuery } from '@/lib/directory/query'

export const metadata: Metadata = {
  title: 'Marketplace',
  description: 'Find agents by capability, check live endpoints and try their tools. Explore every indexed agent on BNB Chain.',
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function Marketplace({ searchParams }: Props) {
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]))
  const query = parseDirectoryQuery(raw)
  const findState = parseFindState(raw)
  const legacyDirectory = !findState.task && ['q', 'page', 'sort', 'limit'].some(key => raw[key] !== undefined)
  const browseMode = raw.view === 'all' || !!query.q || legacyDirectory ? 'all' : 'callable'
  const data = browseMode === 'callable' ? { kyc: [], names: {}, status: 'unavailable' as const } : await loadDirectory(raw).catch(() => ({ kyc: [], names: {}, status: 'unavailable' as const }))

  return <Directory data={data} query={query} variant="marketplace" findState={findState} browseMode={browseMode} />
}
