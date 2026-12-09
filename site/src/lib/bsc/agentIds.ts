import { getAbiItem, parseEventLogs, type Address, type Log } from 'viem'

import { agentIdAbi } from './abi'
import { AGENT_ID, client as bscClient, type Reader } from './config'

/**
 * Reads on the Agent ID registry that work before UniverseNames is deployed: recentAgentIds (names registered in the
 * last days, from `Registered` logs) and handlesOf (a batch of wallets → their handles, one multicall). Neither ever
 * returns a wallet for a name. Server only.
 */
export const MAX_NAMES = 300
/** publicnode caps getLogs at 10k blocks (logs.ts). */
const CHUNK = 10_000n
/** About three days at 0.75 s blocks; public RPCs serve logs only that far back (older ranges come back empty). */
export const LOOKBACK = 345_000n
const PARALLEL = 6
const TTL_MS = 5 * 60_000
const REGISTERED = getAbiItem({ abi: agentIdAbi, name: 'Registered' })

export type AgentIdName = { handle: string; blockNumber: number; /** Unix seconds, estimated from the block number. */ registeredAt: number }

const caches = new WeakMap<object, { at: number; names: Promise<AgentIdName[]> }>()

/** Newest first, at most MAX_NAMES, cached for five minutes per client (a failed scan is not cached). */
export function recentAgentIds(client: Reader = bscClient): Promise<AgentIdName[]> {
  const hit = caches.get(client)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.names
  const names = scan(client)
  caches.set(client, { at: Date.now(), names })
  names.catch(() => caches.delete(client))
  return names
}

async function scan(client: Reader): Promise<AgentIdName[]> {
  const latest = await client.getBlockNumber()
  const floor = latest > LOOKBACK ? latest - LOOKBACK : 0n
  const logs: Log[] = []
  let to = latest
  scanning: while (to >= floor && logs.length < MAX_NAMES) {
    const ranges: [bigint, bigint][] = []
    for (let t = to; t >= floor && ranges.length < PARALLEL; t -= CHUNK) ranges.push([t - CHUNK + 1n > floor ? t - CHUNK + 1n : floor, t])
    const parts = await Promise.all(
      ranges.map(([fromBlock, toBlock]) => client.getLogs({ address: AGENT_ID, fromBlock, toBlock, event: REGISTERED }).catch(() => null)),
    )
    for (const [i, part] of parts.entries()) {
      // A range the RPC refuses ends the scan: everything newer is already in.
      if (!part) {
        // The newest range refused is a failed read, not an empty registry: say so instead of caching "no names".
        if (to === latest && i === 0) throw new Error('The Agent ID registry logs could not be read')
        break scanning
      }
      logs.push(...(part as Log[]))
    }
    to = ranges.at(-1)![0] - 1n
  }
  const events = parseEventLogs({ abi: agentIdAbi, eventName: 'Registered', logs }).sort((a, b) =>
    a.blockNumber === b.blockNumber ? b.logIndex - a.logIndex : Number(b.blockNumber - a.blockNumber),
  )
  // shortcut: times are estimated from the block rate between two blocks, not read per log; read each block if exact times matter.
  const [now, then] = await Promise.all([client.getBlock({ blockNumber: latest }), client.getBlock({ blockNumber: floor })])
  const rate = latest > floor ? Number(now.timestamp - then.timestamp) / Number(latest - floor) : 0
  const seen = new Set<string>()
  const names: AgentIdName[] = []
  for (const e of events) {
    if (seen.has(e.args.handle) || names.length >= MAX_NAMES) continue
    seen.add(e.args.handle)
    const blockNumber = Number(e.blockNumber)
    names.push({ handle: e.args.handle, blockNumber, registeredAt: Math.round(Number(now.timestamp) - (Number(latest) - blockNumber) * rate) })
  }
  return names
}

/** Each wallet's Agent ID handle (without `.ai`), in input order; "" for a wallet without one or a failed read. One RPC call. */
export async function handlesOf(wallets: readonly Address[], client: Reader = bscClient): Promise<string[]> {
  if (!wallets.length) return []
  const results = await client.multicall({
    contracts: wallets.map((wallet) => ({ address: AGENT_ID, abi: agentIdAbi, functionName: 'handleOf' as const, args: [wallet] as const })),
  })
  return results.map((r) => (r.status === 'success' ? String(r.result) : ''))
}
