import type { Address } from 'viem'

import { universeNamesAbi } from '@/lib/bsc/abi'
import { handlesOf } from '@/lib/bsc/agentIds'
import { client, CONTRACT } from '@/lib/bsc/config'

/**
 * Wallets that hold an Agent ID, keyed by lowercase address. `handle` (without `.ai`) is set only when the wallet
 * claimed its page: the hackathon forbids a name-to-wallet lookup, so a name is never shown beside the wallet of a
 * holder that did not opt in.
 */
export type RowNames = Record<string, { handle: null | string }>

/**
 * Which of the given wallets hold an Agent ID (read live from the registry), with the name of those that claimed
 * their page on our contract. A failed read shows no names rather than failing the page.
 */
export async function namesOf(wallets: string[]): Promise<RowNames> {
  const unique = [...new Set(wallets.filter(Boolean).map((w) => w.toLowerCase()))] as Address[]
  try {
    const handles = await handlesOf(unique)
    const named = unique.filter((_, i) => handles[i])
    const claimed = CONTRACT
      ? await client.multicall({
          contracts: named.map((wallet) => ({ abi: universeNamesAbi, address: CONTRACT!, args: [wallet] as const, functionName: 'claimed' as const })),
        })
      : []
    return Object.fromEntries(
      named.map((wallet, i) => [wallet, { handle: claimed[i]?.status === 'success' && claimed[i].result === true ? handles[unique.indexOf(wallet)] : null }]),
    )
  } catch (err) {
    console.error('[directory] name lookup failed:', err instanceof Error ? err.name : 'unknown')
    return {}
  }
}
