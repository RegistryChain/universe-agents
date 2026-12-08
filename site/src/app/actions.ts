'use server'

import { parseDirectoryQuery } from '@/lib/directory/query'
import { namesOf, type RowNames } from '@/lib/directory/names'
import { type DirectoryResults, getDirectoryResults, getOwnedAgents } from '@/lib/directory/results'

export type DirectoryPage = DirectoryResults & { names: RowNames }

/** One page of agents for the URL's query. */
export async function loadDirectory(raw: Record<string, string | undefined>): Promise<DirectoryPage> {
  return withNames(await getDirectoryResults(parseDirectoryQuery(raw)))
}

/** The agents on BNB Chain a wallet owns. Ownership is public, so the address alone is enough. */
export async function loadOwned(owner: string): Promise<DirectoryPage> {
  return withNames(await getOwnedAgents(owner))
}

async function withNames(results: DirectoryResults): Promise<DirectoryPage> {
  const names = results.status === 'ok' ? await namesOf(results.rows.flatMap((r) => [r.owner, r.agentWallet])) : {}
  return { ...results, names }
}
