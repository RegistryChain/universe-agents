import { encodeAbiParameters, encodeEventTopics, keccak256, toBytes, type Address } from 'viem'
import { describe, expect, it } from 'vitest'

import { agentIdAbi } from './abi'
import { handlesOf, LOOKBACK, MAX_NAMES, recentAgentIds } from './agentIds'
import { AGENT_ID } from './config'
import { fakeDeps } from './fake'

const OWNER = '0x3333333333333333333333333333333333333333'

/** A raw Registered log as the RPC sends it: the decoding is the code's job. */
const registered = (handle: string, blockNumber: bigint, logIndex = 0) => ({
  address: AGENT_ID,
  topics: encodeEventTopics({ abi: agentIdAbi, eventName: 'Registered', args: { labelhash: keccak256(toBytes(handle)), owner: OWNER } }),
  data: encodeAbiParameters([{ type: 'string' }], [handle]),
  blockNumber,
  logIndex,
  transactionHash: `0x${blockNumber.toString(16).padStart(64, '0')}`,
  blockHash: `0x${'00'.repeat(32)}`,
  transactionIndex: 0,
  removed: false,
})

describe('recentAgentIds', () => {
  it('the event is the registry Registered topic', () => {
    expect(encodeEventTopics({ abi: agentIdAbi, eventName: 'Registered' })[0]).toBe('0x663d34a86c6277aafbd5c6912c96cc5df091e6702ea3ea91b8f378adcbd8a5e5')
  })

  it('decodes names newest first, one per name, never the owner; times from the block rate', async () => {
    const latest = 1_000_000n
    const logs = [registered('old', latest - 300_000n), registered('alice', latest - 5n, 0), registered('bob', latest - 5n, 1), registered('alice', latest - 1n)]
    const ranges: [bigint, bigint][] = []
    const { client } = fakeDeps({
      latest,
      getLogs: async ({ fromBlock, toBlock }) => (ranges.push([fromBlock, toBlock]), logs.filter((l) => l.blockNumber >= fromBlock && l.blockNumber <= toBlock)),
      // One second per block.
      getBlock: async ({ blockNumber }) => ({ timestamp: 1_700_000_000n + (blockNumber ?? 0n) }),
    })
    const names = await recentAgentIds(client)
    expect(names).toEqual([
      { handle: 'alice', blockNumber: 999_999, registeredAt: 1_700_999_999 },
      { handle: 'bob', blockNumber: 999_995, registeredAt: 1_700_999_995 },
      { handle: 'old', blockNumber: 700_000, registeredAt: 1_700_700_000 },
    ])
    expect(JSON.stringify(names)).not.toContain(OWNER.slice(2))
    // 10k ranges from the head back to LOOKBACK, contiguous
    expect(ranges[0]).toEqual([latest - 9_999n, latest])
    expect(ranges.at(-1)![0]).toBe(latest - LOOKBACK)
    ranges.slice(1).forEach(([, to], i) => expect(to).toBe(ranges[i]![0] - 1n))
    // cached for a few minutes
    const before = ranges.length
    expect(await recentAgentIds(client)).toBe(names)
    expect(ranges).toHaveLength(before)
  })

  it('stops at a range the RPC refuses and at MAX_NAMES', async () => {
    const latest = 100_000n
    const { client } = fakeDeps({
      latest,
      getLogs: async ({ fromBlock, toBlock }) => {
        if (toBlock < 80_000n) throw new Error('history pruned')
        return Array.from({ length: 200 }, (_, i) => registered(`n${toBlock}x${i}`, toBlock, i))
      },
    })
    const names = await recentAgentIds(client)
    expect(names).toHaveLength(MAX_NAMES)
    expect(names[0]!.handle).toBe('n100000x199')
  })

  it('fails, and is not cached, when even the newest range is refused', async () => {
    let refuse = true
    const { client } = fakeDeps({
      latest: 100_000n,
      getLogs: async ({ toBlock }) => {
        if (refuse) throw new Error('rate limited')
        return toBlock === 100_000n ? [registered('alice', 99_999n)] : []
      },
    })
    await expect(recentAgentIds(client)).rejects.toThrow('could not be read')
    refuse = false
    expect((await recentAgentIds(client)).map((n) => n.handle)).toEqual(['alice'])
  })
})

describe('handlesOf', () => {
  it('one handle per wallet in order, "" when none or the read fails', async () => {
    const wallets: Address[] = [OWNER, '0x1111111111111111111111111111111111111111', '0x2222222222222222222222222222222222222222']
    const { client } = fakeDeps({
      reads: {
        handleOf: ([w]) => {
          if (w === wallets[2]) throw new Error('revert')
          return w === OWNER ? 'quiet' : ''
        },
      },
    })
    expect(await handlesOf(wallets, client)).toEqual(['quiet', '', ''])
    expect(await handlesOf([], client)).toEqual([])
  })
})
