import type { Address, Hex } from 'viem'

import { universeNamesAbi } from './abi'
import type { Deps } from './config'

/** Exports scanLogs (every UniverseNames event since FROM_BLOCK, chunked and cached), receipts, firstSeen, holders, recent, claimedNames, NameLog, MAX_CHUNK, MIN_CHUNK. Server only. */
export type NameLog = { eventName: string; args: Record<string, unknown>; blockNumber: bigint; transactionHash: Hex; logIndex: number }

const EVENTS = universeNamesAbi.filter((i): i is Extract<(typeof universeNamesAbi)[number], { type: 'event' }> => i.type === 'event')

/** publicnode caps getLogs at 10k blocks (checked 2026-12-07); halve on errors down to 1k. */
export const MAX_CHUNK = 10_000n
export const MIN_CHUNK = 1_000n
const DAY_BLOCKS = 115_000n
const TTL_MS = 15_000
/** Ranges read at once: a cold instance reads a day (~12 ranges) in two rounds instead of twelve. */
const PARALLEL = 6

type Cache = { contract: Address; toBlock: bigint; logs: NameLog[]; at: number; chunk: bigint; pending?: Promise<NameLog[]> }
/** One cache per client, so tests with their own fake client never share one. */
const caches = new WeakMap<object, Cache>()

/**
 * All contract events in block order. Each call after the 15 s cache reads only the new blocks.
 * shortcut: logs from a reorged block stay cached until the instance restarts; fine on BNB Chain's fast finality.
 */
export async function scanLogs(deps: Pick<Deps, 'client' | 'contract' | 'fromBlock'>): Promise<NameLog[]> {
  let cache = caches.get(deps.client)
  if (!cache || cache.contract !== deps.contract) {
    cache = { contract: deps.contract, toBlock: -1n, logs: [], at: 0, chunk: MAX_CHUNK }
    caches.set(deps.client, cache)
  }
  if (Date.now() - cache.at < TTL_MS) return cache.logs
  const c = cache
  c.pending ??= extend(deps, c).finally(() => {
    c.pending = undefined
  })
  return c.pending
}

async function extend(deps: Pick<Deps, 'client' | 'contract' | 'fromBlock'>, cache: Cache): Promise<NameLog[]> {
  const latest = await deps.client.getBlockNumber()
  // shortcut: without FROM_BLOCK only the last ~day is read; set NEXT_PUBLIC_UNIVERSE_NAMES_FROM_BLOCK to the deploy block.
  const start = deps.fromBlock ?? (latest > DAY_BLOCKS ? latest - DAY_BLOCKS : 0n)
  let from = cache.toBlock >= 0n ? cache.toBlock + 1n : start
  while (from <= latest) {
    const ranges: [bigint, bigint][] = []
    for (let f = from; f <= latest && ranges.length < PARALLEL; f += cache.chunk) ranges.push([f, f + cache.chunk - 1n < latest ? f + cache.chunk - 1n : latest])
    try {
      const parts = await Promise.all(
        ranges.map(([fromBlock, toBlock]) => deps.client.getLogs({ address: deps.contract, events: EVENTS, fromBlock, toBlock, strict: true })),
      )
      for (const logs of parts) cache.logs.push(...(logs as unknown as NameLog[]))
      cache.toBlock = ranges[ranges.length - 1]![1]
      from = cache.toBlock + 1n
    } catch (e) {
      if (cache.chunk / 2n < MIN_CHUNK) throw e
      cache.chunk /= 2n
    }
  }
  cache.at = Date.now()
  return cache.logs
}

const lower = (v: unknown) => (typeof v === 'string' ? v.toLowerCase() : '')

/** Payments to `wallet` from Paid and PaidToken logs; paying yourself costs only gas, so it is not a receipt. */
export function receipts(logs: NameLog[], wallet: Address) {
  const w = wallet.toLowerCase()
  const paid = logs.filter((l) => (l.eventName === 'Paid' || l.eventName === 'PaidToken') && lower(l.args.to) === w && lower(l.args.from) !== w)
  return {
    paymentsReceived: paid.length,
    distinctPayers: new Set(paid.map((l) => lower(l.args.from))).size,
    distinctHolderPayers: new Set(paid.filter((l) => l.args.fromHolder === true).map((l) => lower(l.args.from))).size,
  }
}

/** Block of the first log that names `wallet` (as holder, wallet, payer or payee); null when none does. */
export function firstSeen(logs: NameLog[], wallet: Address): number | null {
  const w = wallet.toLowerCase()
  const log = logs.find((l) => [l.args.holder, l.args.wallet, l.args.from, l.args.to].some((a) => lower(a) === w))
  return log ? Number(log.blockNumber) : null
}

/** The wallet that sent the transaction behind a log (CheckedIn's `holder` is a bool, so `wallet` goes first). */
const actor = (l: NameLog) => String(l.args.wallet ?? l.args.from ?? l.args.holder ?? '')

/** Distinct wallets that held an Agent ID when they acted: claims, records, links, holder check-ins, holder payments. */
export function holders(logs: NameLog[]): number {
  const gated = logs.filter(
    (l) =>
      ['NameClaimed', 'TextChanged', 'AgentLinked'].includes(l.eventName) ||
      (l.eventName === 'CheckedIn' && l.args.holder === true) ||
      ((l.eventName === 'Paid' || l.eventName === 'PaidToken') && l.args.fromHolder === true),
  )
  return new Set(gated.map((l) => actor(l).toLowerCase())).size
}

/** Newest first. `handle` is the claimed name, the payee's name for payments, else the acting wallet's name. */
export function recent(logs: NameLog[], limit = 20) {
  const byHash = new Map<string, string>()
  const byHolder = new Map<string, string>()
  for (const l of logs) {
    if (l.eventName !== 'NameClaimed') continue
    byHash.set(String(l.args.labelhash), String(l.args.label))
    byHolder.set(lower(l.args.holder), String(l.args.label))
  }
  return logs
    .slice(-limit)
    .reverse()
    .map((l) => ({
      type: l.eventName,
      wallet: actor(l),
      handle:
        l.eventName === 'NameClaimed'
          ? String(l.args.label)
          : l.eventName === 'Paid' || l.eventName === 'PaidToken'
            ? (byHash.get(String(l.args.labelhash)) ?? '')
            : (byHolder.get(actor(l).toLowerCase()) ?? ''),
      txHash: l.transactionHash,
      blockNumber: Number(l.blockNumber),
    }))
}

/** Claimed pages from NameClaimed logs (the event's `label` is the handle), newest first, one per handle. */
export function claimedNames(logs: NameLog[]) {
  const seen = new Set<string>()
  return logs
    .filter((l) => l.eventName === 'NameClaimed')
    .reverse()
    .flatMap((l) => {
      const handle = String(l.args.label)
      if (seen.has(handle)) return []
      seen.add(handle)
      return [{ handle, wallet: String(l.args.holder), blockNumber: Number(l.blockNumber) }]
    })
}
