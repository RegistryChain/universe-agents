import { type Address, erc20Abi } from 'viem'

import { humanBinderAbi } from './abi'
import { BABT, XHUMAN, client as bscClient, type Reader } from './config'

/** Exports kycHolders and holdsKyc: who holds a Binance Account Bound token (BAB), read live from BNB Chain. Server only. */

const WALLET = /^0x[0-9a-f]{40}$/

/**
 * Which of the wallets hold a BAB token, as lowercase addresses. Binance issues one, non-transferable, to an account
 * that passed its identity check, so it says a checked person stands behind the wallet and nothing about who.
 */
export async function kycHolders(wallets: readonly string[], client: Pick<Reader, 'multicall'> = bscClient): Promise<Set<string>> {
  const unique = [...new Set(wallets.map((w) => w.toLowerCase()).filter((w) => WALLET.test(w)))] as Address[]
  if (!unique.length) {
    return new Set()
  }
  const results = await client.multicall({
    // 20,000 bytes of calls a request read 14,875 wallets in 0.9 s with no failed read; 100,000 ran out of gas (measured 2026-12-09).
    batchSize: 20_000,
    // The token is an ERC-721: balanceOf has the same shape as the ERC-20 one viem ships.
    contracts: unique.map((wallet) => ({ abi: erc20Abi, address: BABT, args: [wallet] as const, functionName: 'balanceOf' as const })),
  })
  return new Set(unique.filter((_, i) => results[i].status === 'success' && (results[i].result as bigint) > 0n))
}

/** One wallet; false when the read fails, so a slow node never fails the page that asks. */
export const holdsKyc = (wallet: string, client?: Pick<Reader, 'multicall'>) =>
  kycHolders([wallet], client).then(
    (holders) => holders.size > 0,
    () => false,
  )

/** Wallets the third-party xHuman binder marks as human. Failed reads mean no signal. */
export async function humanVerified(wallets: readonly string[], client: Pick<Reader, 'multicall'> = bscClient): Promise<Set<string>> {
  const unique = [...new Set(wallets.map((w) => w.toLowerCase()).filter((w) => WALLET.test(w)))] as Address[]
  if (!unique.length) return new Set()
  try {
    const results = await client.multicall({
      batchSize: 20_000,
      contracts: unique.map((wallet) => ({ abi: humanBinderAbi, address: XHUMAN, args: [wallet] as const, functionName: 'isVerifiedHuman' as const })),
    })
    return new Set(unique.filter((_, i) => results[i]?.status === 'success' && results[i].result === true))
  } catch {
    return new Set()
  }
}
