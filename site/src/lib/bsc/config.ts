import { createPublicClient, getAddress, http, isAddress, type Address, type PublicClient } from 'viem'
import { bsc } from 'viem/chains'

/** Exports the BNB Chain settings (CHAIN_ID, CONTRACT, FROM_BLOCK, RPC_URL, AGENT_ID, IDENTITY, USDT, USDC, TOKENS), the public `client`, the `Reader` and `Deps` types the logic takes, and `serverDeps()`. */
export const CHAIN_ID = bsc.id

const configured = process.env.NEXT_PUBLIC_UNIVERSE_NAMES_ADDRESS?.trim() ?? ''
/** The deployed UniverseNames; null until it is deployed (every API route then answers 503). */
export const CONTRACT: Address | null = isAddress(configured) ? getAddress(configured) : null

const fromBlock = process.env.NEXT_PUBLIC_UNIVERSE_NAMES_FROM_BLOCK?.trim() ?? ''
/** First block the log scans read (the deploy block); null scans only the last day. */
export const FROM_BLOCK: bigint | null = /^\d{1,12}$/.test(fromBlock) ? BigInt(fromBlock) : null

export const RPC_URL = process.env.BSC_RPC_URL?.trim() || 'https://bsc-rpc.publicnode.com'

export const AGENT_ID: Address = '0x60b9262456de011f7d15a54cdd8c48baaa8b022f'
export const IDENTITY: Address = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432'
export const USDT: Address = '0x55d398326f99059fF775485246999027B3197955'
export const USDC: Address = '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d'
/** Binance Account Bound token (BAB): one non-transferable token per account that passed Binance's identity check. */
export const BABT: Address = '0x2B09d47D550061f995A3b5C6F0Fd58005215D7c8'
/** Third-party twin3/xHuman binder on BNB Chain. */
export const XHUMAN: Address = '0x041EE45770F954419cd1040598ebb64A0a777fb0'
/** The only tokens payToken takes; both have 18 decimals on BNB Chain. */
export const TOKENS: Record<Address, 'USDT' | 'USDC'> = { [USDT]: 'USDT', [USDC]: 'USDC' }

// Not batched: publicnode answers a batch of getLogs one by one, so parallel ranges need separate requests.
export const client = createPublicClient({ chain: bsc, transport: http(RPC_URL, { timeout: 10_000 }) })

export type Reader = Pick<PublicClient, 'readContract' | 'getLogs' | 'getBlockNumber' | 'getBlock' | 'multicall'>

/** Everything the logic reads, passed in so tests swap the chain. */
export type Deps = {
  client: Reader
  contract: Address
  fromBlock: bigint | null
}

/** null until NEXT_PUBLIC_UNIVERSE_NAMES_ADDRESS is set. */
export function serverDeps(): Deps | null {
  return CONTRACT ? { client: client as Reader, contract: CONTRACT, fromBlock: FROM_BLOCK } : null
}
