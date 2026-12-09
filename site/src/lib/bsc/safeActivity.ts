import { decodeEventLog, type Address, type Hex } from 'viem'
import { client as bscClient, type Reader } from './config'
import { allowanceModuleAbi, SAFE_BSC } from './safe'

const event = allowanceModuleAbi.find((item) => item.type === 'event' && item.name === 'ExecuteAllowanceTransfer')!
const DEPLOYED = 12_106_342n
export type Spend = { blockNumber: bigint; transactionHash: Hex; logIndex: number; timestamp: number; delegate: Address; recipient: Address; token: Address; amount: bigint }
export type ActivityWindow = { spends: Spend[]; fromBlock: bigint; toBlock: bigint; fromTime: number; toTime: number; stopped: boolean }
type ActivityClient = Pick<Reader, 'getBlock' | 'getLogs'>
type RawLog = { data: Hex; topics: readonly Hex[]; blockNumber: bigint | null; transactionHash: Hex | null; logIndex: number | null; removed?: boolean }

export function decodeSpend(log: RawLog, safe: Address, timestamp: number): Spend | null {
  if (log.removed || log.blockNumber === null || log.transactionHash === null || log.logIndex === null) return null
  try {
    const decoded = decodeEventLog({ abi: allowanceModuleAbi, eventName: 'ExecuteAllowanceTransfer', data: log.data, topics: log.topics as [Hex, ...Hex[]], strict: true })
    if (decoded.args.safe.toLowerCase() !== safe.toLowerCase()) return null
    return { blockNumber: log.blockNumber, transactionHash: log.transactionHash, logIndex: log.logIndex, timestamp, delegate: decoded.args.delegate, recipient: decoded.args.to, token: decoded.args.token, amount: decoded.args.value }
  } catch { return null }
}

/** Backwards, bounded RPC ranges; 24 hours is measured from block timestamps, not an assumed block rate. */
export async function readSafeActivity(safe: Address, options: { day?: boolean; signal?: AbortSignal; onProgress?: (window: ActivityWindow) => void } = {}, client: ActivityClient = bscClient): Promise<ActivityWindow> {
  const latest = await client.getBlock()
  const toBlock = latest.number!
  const toTime = Number(latest.timestamp)
  let end = toBlock, chunk = 5_000n
  const floor = options.day ? DEPLOYED : (toBlock - 9_999n > DEPLOYED ? toBlock - 9_999n : DEPLOYED)
  let window: ActivityWindow = { spends: [], fromBlock: toBlock, toBlock, fromTime: toTime, toTime, stopped: false }
  while (end >= floor && !options.signal?.aborted) {
    const start = end - chunk + 1n > floor ? end - chunk + 1n : floor
    let logs
    try { logs = await client.getLogs({ address: SAFE_BSC.allowanceModule, event, args: { safe }, fromBlock: start, toBlock: end, strict: true }) }
    catch (error) { if (options.signal?.aborted) break; if (chunk <= 1_000n) throw error; chunk = chunk / 2n < 1_000n ? 1_000n : chunk / 2n; continue }
    if (options.signal?.aborted) break
    const first = await client.getBlock({ blockNumber: start })
    const times = new Map<bigint, number>([[start, Number(first.timestamp)], [toBlock, toTime]])
    // Sequential block reads keep large histories gentle on the public RPC and on this device.
    for (const log of logs) {
      if (options.signal?.aborted) break
      if (log.blockNumber !== null && !times.has(log.blockNumber)) times.set(log.blockNumber, Number((await client.getBlock({ blockNumber: log.blockNumber })).timestamp))
    }
    if (options.signal?.aborted) break
    const spends = logs.flatMap((log) => { const spend = decodeSpend(log, safe, times.get(log.blockNumber!)!); return spend && (!options.day || spend.timestamp >= toTime - 86400) ? [spend] : [] })
    window = { ...window, fromBlock: start, fromTime: options.day ? Math.max(Number(first.timestamp), toTime - 86400) : Number(first.timestamp), spends: [...window.spends, ...spends].sort((a, b) => a.blockNumber === b.blockNumber ? b.logIndex - a.logIndex : a.blockNumber > b.blockNumber ? -1 : 1) }
    options.onProgress?.(window)
    if (options.day && Number(first.timestamp) <= toTime - 86400) break
    end = start - 1n
  }
  return { ...window, stopped: options.signal?.aborted ?? false }
}
