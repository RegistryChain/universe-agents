import { describe, expect, it } from 'vitest'

import { fakeDeps, log } from './fake'
import { claimedNames, holders, recent, scanLogs, type NameLog } from './logs'
import { stats } from './stats'

const A = '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa'
const B = '0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB'
const C = '0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC'

describe('scanLogs', () => {
  it('reads 10k-block ranges six at a time, halves when the RPC refuses, and keeps every log in order', async () => {
    const ranges: [bigint, bigint][] = []
    const all = [log('CheckedIn', { wallet: A, holder: true }, 5n), log('CheckedIn', { wallet: B, holder: false }, 55_000n), log('CheckedIn', { wallet: C, holder: true }, 100_000n)]
    const deps = fakeDeps({
      latest: 100_000n,
      getLogs: async ({ fromBlock, toBlock }) => {
        ranges.push([fromBlock, toBlock])
        if (toBlock - fromBlock + 1n > 5_000n) throw new Error('block range too large')
        return all.filter((l) => l.blockNumber >= fromBlock && l.blockNumber <= toBlock)
      },
    })
    const logs = await scanLogs(deps)
    expect(logs.map((l) => l.blockNumber)).toEqual([5n, 55_000n, 100_000n])
    // first round: six refused 10k ranges; then contiguous 5k ranges from 0 to the head
    expect(ranges.slice(0, 6)).toEqual([0n, 1n, 2n, 3n, 4n, 5n].map((i) => [i * 10_000n, i * 10_000n + 9_999n]))
    const ok = ranges.slice(6)
    expect(ok[0]).toEqual([0n, 4_999n])
    expect(ok.at(-1)).toEqual([100_000n, 100_000n])
    ok.slice(1).forEach(([from], i) => expect(from).toBe(ok[i]![1] + 1n))
    // cached: a second call within 15 s reads nothing
    const before = ranges.length
    await scanLogs(deps)
    expect(ranges).toHaveLength(before)
  })

  it('gives up below 1k blocks', async () => {
    const deps = fakeDeps({
      latest: 10n,
      getLogs: async () => {
        throw new Error('rpc down')
      },
    })
    await expect(scanLogs(deps)).rejects.toThrow('rpc down')
  })

  it('starts a day back when FROM_BLOCK is unset', async () => {
    const ranges: bigint[] = []
    const deps = { ...fakeDeps({ latest: 1_000_000n, getLogs: async ({ fromBlock }) => (ranges.push(fromBlock), []) }), fromBlock: null }
    await scanLogs(deps)
    expect(ranges[0]).toBe(885_000n)
  })
})

describe('stats', () => {
  const logs: NameLog[] = [
    log('NameClaimed', { holder: A, labelhash: '0xa1', label: 'alpha' }, 10n),
    log('CheckedIn', { wallet: B, holder: false }, 11n),
    log('CheckedIn', { wallet: C, holder: true }, 12n),
    log('TextChanged', { holder: A, key: 'url', value: 'https://a.example' }, 13n),
    log('Paid', { from: B, to: A, labelhash: '0xa1', amount: 5n, memo: '', fromHolder: false }, 14n),
    log('NameClaimed', { holder: C, labelhash: '0xc1', label: 'gamma' }, 15n),
    log('AgentLinked', { holder: C, agentId: 7n }, 16n),
  ]

  it('counts distinct holders that acted (not plain senders or payees)', () => {
    expect(holders(logs)).toBe(2)
  })

  it('lists recent activity newest first with the name involved', () => {
    expect(recent(logs, 4)).toEqual([
      { type: 'AgentLinked', wallet: C, handle: 'gamma', txHash: logs[6]!.transactionHash, blockNumber: 16 },
      { type: 'NameClaimed', wallet: C, handle: 'gamma', txHash: logs[5]!.transactionHash, blockNumber: 15 },
      { type: 'Paid', wallet: B, handle: 'alpha', txHash: logs[4]!.transactionHash, blockNumber: 14 },
      { type: 'TextChanged', wallet: A, handle: 'alpha', txHash: logs[3]!.transactionHash, blockNumber: 13 },
    ])
  })

  it('lists claimed pages newest first, one per handle', () => {
    expect(claimedNames([...logs, log('NameClaimed', { holder: A, labelhash: '0xa1', label: 'alpha' }, 17n)])).toEqual([
      { handle: 'alpha', wallet: A, blockNumber: 17 },
      { handle: 'gamma', wallet: C, blockNumber: 15 },
    ])
  })

  it('joins contract counters and logs', async () => {
    const deps = fakeDeps({ logs, latest: 20n, reads: { names: () => 1n, checkIns: () => 2n, payments: () => 1n } })
    const s = await stats(deps)
    expect(s).toMatchObject({ contract: deps.contract, names: 1, checkIns: 2, payments: 1, holders: 2 })
    expect(s.recent).toHaveLength(7)
    expect(() => JSON.stringify(s)).not.toThrow()
  })
})
