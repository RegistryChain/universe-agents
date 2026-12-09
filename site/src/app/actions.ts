'use server'

import { parseDirectoryQuery } from '@/lib/directory/query'
import { kycHolders } from '@/lib/bsc/kyc'
import { namesOf, type RowNames } from '@/lib/directory/names'
import { type DirectoryResults, getDirectoryResults, getMarketSample, getOwnedAgents, type MarketSample } from '@/lib/directory/results'

/** `kyc`: the rows' owners and agent wallets (lowercase) that hold a Binance KYC token (BAB). */
export type DirectoryPage = DirectoryResults & { names: RowNames; kyc: string[] }

/** One page of agents for the URL's query. */
export async function loadDirectory(raw: Record<string, string | undefined>): Promise<DirectoryPage> {
  return withNames(await getDirectoryResults(parseDirectoryQuery(raw)))
}

/** The agents on BNB Chain a wallet owns. Ownership is public, so the address alone is enough. */
export async function loadOwned(owner: string): Promise<DirectoryPage> {
  // The wallet itself is asked too, so its page can say so before it owns an agent.
  return withNames(await getOwnedAgents(owner), [owner])
}

async function withNames(results: DirectoryResults, more: string[] = []): Promise<DirectoryPage> {
  if (results.status !== 'ok') {
    return { ...results, kyc: [], names: {} }
  }
  const wallets = results.rows.flatMap((r) => [r.owner, r.agentWallet])
  const [names, kyc] = await Promise.all([namesOf(wallets), kycHolders([...wallets, ...more]).catch(() => new Set<string>())])
  return { ...results, kyc: [...kyc], names }
}

/** What the marketplace's numbers are counted over: the newest corporations and the rated ones. */
export async function loadMarket(): Promise<MarketSample | null> {
  return getMarketSample()
}
