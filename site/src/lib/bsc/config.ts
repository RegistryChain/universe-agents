import { createPublicClient, getAddress, http, isAddress, type Address, type Hex, type PublicClient } from 'viem'
import { bsc, mainnet } from 'viem/chains'

import { API } from '@/lib/agents'

/** Exports the BNB Chain settings (CHAIN_ID, CONTRACT, FROM_BLOCK, RPC_URL, AGENT_ID, IDENTITY, USDT, USDC, TOKENS), UNIVERSE_REGISTRY on Ethereum, the public `client`, the `Reader` and `Deps` types the logic takes, and `serverDeps()`. */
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
/** The only tokens payToken takes; both have 18 decimals on BNB Chain. */
export const TOKENS: Record<Address, 'USDT' | 'USDC'> = { [USDT]: 'USDT', [USDC]: 'USDC' }

// Not batched: publicnode answers a batch of getLogs one by one, so parallel ranges need separate requests.
export const client = createPublicClient({ chain: bsc, transport: http(RPC_URL, { timeout: 10_000 }) })

/** universe.eth's ENSv2 subregistry on Ethereum (immutable `registry()` of UniverseRegistrar, docs/registrar.md): labels rented there are taken. */
export const UNIVERSE_REGISTRY: Address = '0x4182bF644630131B6142f370427330ea943fe09d'
const ethereum = createPublicClient({ chain: mainnet, transport: http('https://ethereum-rpc.publicnode.com', { timeout: 10_000 }) })

export type Reader = Pick<PublicClient, 'readContract' | 'getLogs' | 'getBlockNumber'>

/** Everything the logic reads, passed in so tests swap the chain and the gateway. */
export type Deps = {
  client: Reader
  /** Ethereum mainnet, for labels rented through UniverseRegistrar. */
  ethereum: Pick<PublicClient, 'readContract'>
  contract: Address
  fromBlock: bigint | null
  /** CLAIM_SIGNER_KEY; null keeps permits off. */
  signerKey: Hex | null
  /** The universe.eth gateway (AGENTS_API_URL). */
  api: string
  fetch: typeof fetch
  /** Unix seconds. */
  now: () => number
}

/** null until NEXT_PUBLIC_UNIVERSE_NAMES_ADDRESS is set. */
export function serverDeps(): Deps | null {
  if (!CONTRACT) return null
  const key = process.env.CLAIM_SIGNER_KEY?.trim() ?? ''
  return {
    client: client as Reader,
    ethereum: ethereum as Pick<PublicClient, 'readContract'>,
    contract: CONTRACT,
    fromBlock: FROM_BLOCK,
    signerKey: /^0x[0-9a-fA-F]{64}$/.test(key) ? (key as Hex) : null,
    api: API,
    fetch: (input, init) => fetch(input, init),
    now: () => Math.floor(Date.now() / 1000),
  }
}
