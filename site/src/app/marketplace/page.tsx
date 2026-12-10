import type { Metadata } from 'next'

import { loadDirectory } from '@/app/actions'
import { Directory } from '@/components/directory/Directory'
import { parseFindState } from '@/components/find/helpers'
import { parseDirectoryQuery } from '@/lib/directory/query'

export const metadata: Metadata = {
  title: 'Marketplace',
  description: 'Find an Agent Corporation on BNB Chain, inspect its ERC-8004 identity, and check who stands behind it.',
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function Marketplace({ searchParams }: Props) {
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]))
  const query = parseDirectoryQuery(raw)
  const findState = parseFindState(raw)
  const data = findState.task ? { kyc: [], names: {}, status: 'unavailable' as const } : await loadDirectory(raw).catch(() => ({ kyc: [], names: {}, status: 'unavailable' as const }))

  return <Directory data={data} query={query} variant="marketplace" findState={findState} />
}
