import { readFileSync } from 'node:fs'

import { getAddress, type Address, type Hex } from 'viem'

import type { Deps, Reader } from './config'
import type { NameLog } from './logs'

/** Test helper only: exports fakeDeps (a fake chain and gateway behind the Deps the logic takes), log, and the shared permit vector. */
// Read at run time, not imported: the site's build must not depend on files outside site/.
export const vector = JSON.parse(readFileSync(new URL('../../../../test/vectors/universe-names-permit.json', import.meta.url), 'utf8')) as {
  privateKey: Hex
  signer: Address
  contract: Address
  holder: Address
  label: string
  now: number
  deadline: number
  digest: Hex
  signature: Hex
}

type Reads = Record<string, (args: readonly unknown[]) => unknown>

export function fakeDeps(
  o: {
    reads?: Reads
    logs?: NameLog[]
    latest?: bigint
    /** Gateway path → status (body `{ reserved: null }` for 200 unless given). */
    gateway?: Record<string, number | { status: number; body: unknown }>
    signerKey?: Hex | null
    getLogs?: (range: { fromBlock: bigint; toBlock: bigint }) => Promise<NameLog[]>
    /** Ethereum subregistry `getExpiry(labelhash)`; 0 (never rented) unless given. */
    getExpiry?: (id: bigint) => bigint | Promise<bigint>
  } = {},
): Deps & { gatewayCalls: string[] } {
  const gatewayCalls: string[] = []
  const client = {
    readContract: async ({ functionName, args }: { functionName: string; args?: readonly unknown[] }) => {
      const read = o.reads?.[functionName]
      if (!read) throw new Error(`unexpected read ${functionName}`)
      return read(args ?? [])
    },
    getBlockNumber: async () => o.latest ?? 1_000n,
    getLogs:
      o.getLogs ??
      (async ({ fromBlock, toBlock }: { fromBlock: bigint; toBlock: bigint }) =>
        (o.logs ?? []).filter((l) => l.blockNumber >= fromBlock && l.blockNumber <= toBlock)),
  }
  const fetch = async (url: string | URL | Request) => {
    const path = String(url).replace('https://gateway.test', '')
    gatewayCalls.push(path)
    const hit = o.gateway?.[path]
    if (hit === undefined) return path.startsWith('/agents/') ? Response.json({ message: 'no such agent' }, { status: 404 }) : Response.json({ reserved: null })
    if (typeof hit === 'number') {
      if (hit === 0) throw new TypeError('fetch failed')
      return Response.json(hit === 200 ? { reserved: null } : { message: 'x' }, { status: hit })
    }
    return Response.json(hit.body, { status: hit.status })
  }
  const ethereum = { readContract: async ({ args }: { args: readonly [bigint] }) => (o.getExpiry ? o.getExpiry(args[0]) : 0n) }
  return {
    client: client as unknown as Reader,
    ethereum: ethereum as unknown as Deps['ethereum'],
    contract: getAddress(vector.contract),
    fromBlock: 0n,
    signerKey: o.signerKey === undefined ? (vector.privateKey as Hex) : o.signerKey,
    api: 'https://gateway.test',
    fetch: fetch as typeof globalThis.fetch,
    now: () => vector.now,
    gatewayCalls,
  }
}

/** A decoded log as getLogs returns it with `events` and `strict`. */
export const log = (eventName: string, args: Record<string, unknown>, blockNumber: bigint, logIndex = 0): NameLog => ({
  eventName,
  args,
  blockNumber,
  logIndex,
  transactionHash: `0x${blockNumber.toString(16).padStart(64, '0')}`,
})
