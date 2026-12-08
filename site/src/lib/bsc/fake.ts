import { getAddress } from 'viem'

import type { Deps, Reader } from './config'
import type { NameLog } from './logs'

/** Test helper only: exports fakeDeps (a fake chain behind the Deps the logic takes) and log. */
type Reads = Record<string, (args: readonly unknown[]) => unknown>

export const CONTRACT = getAddress('0xC0ffee254729296a45a3885639AC7E10F9d54979')

export function fakeDeps(
  o: {
    reads?: Reads
    logs?: NameLog[]
    latest?: bigint
    getLogs?: (range: { address?: string; fromBlock: bigint; toBlock: bigint }) => Promise<unknown[]>
    getBlock?: (q: { blockNumber?: bigint }) => Promise<{ timestamp: bigint }>
  } = {},
): Deps {
  const readContract = async ({ functionName, args }: { functionName: string; args?: readonly unknown[] }) => {
    const read = o.reads?.[functionName]
    if (!read) throw new Error(`unexpected read ${functionName}`)
    return read(args ?? [])
  }
  const client = {
    readContract,
    multicall: async ({ contracts }: { contracts: { functionName: string; args?: readonly unknown[] }[] }) =>
      Promise.all(
        contracts.map((c) =>
          readContract(c).then(
            (result) => ({ status: 'success', result }),
            (error: unknown) => ({ status: 'failure', error }),
          ),
        ),
      ),
    getBlockNumber: async () => o.latest ?? 1_000n,
    getBlock: o.getBlock ?? (async ({ blockNumber }: { blockNumber?: bigint } = {}) => ({ timestamp: blockNumber ?? 0n })),
    getLogs:
      o.getLogs ??
      (async ({ fromBlock, toBlock }: { fromBlock: bigint; toBlock: bigint }) =>
        (o.logs ?? []).filter((l) => l.blockNumber >= fromBlock && l.blockNumber <= toBlock)),
  }
  return { client: client as unknown as Reader, contract: CONTRACT, fromBlock: 0n }
}

/** A decoded log as getLogs returns it with `events` and `strict`. */
export const log = (eventName: string, args: Record<string, unknown>, blockNumber: bigint, logIndex = 0): NameLog => ({
  eventName,
  args,
  blockNumber,
  logIndex,
  transactionHash: `0x${blockNumber.toString(16).padStart(64, '0')}`,
})
