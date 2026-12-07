import { zeroAddress } from 'viem'
import { describe, expect, it } from 'vitest'

import { check, verdictOf, type Facts } from './check'
import { fakeDeps, log } from './fake'
import { AI_REFUSAL } from './input'

const W = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
const P1 = '0x1111111111111111111111111111111111111111'
const P2 = '0x2222222222222222222222222222222222222222'

const base: Facts = {
  holdsAgentId: true,
  label: 'luna-trader',
  agentLinked: false,
  agentId: null,
  agentStillControlled: false,
  checkedIn: true,
  paymentsReceived: 0,
  distinctPayers: 0,
  distinctHolderPayers: 0,
}

describe('verdictOf', () => {
  it.each([
    ['Agent ID + name', {}, 'verified'],
    ['Agent ID + name + controlled agent', { agentLinked: true, agentId: '7', agentStillControlled: true }, 'verified'],
    ['linked agent no longer controlled', { agentLinked: true, agentId: '7', agentStillControlled: false }, 'unverified'],
    ['name but Agent ID lost', { holdsAgentId: false }, 'unverified'],
    ['Agent ID but no name', { label: null }, 'unverified'],
    ['neither', { holdsAgentId: false, label: null }, 'unknown'],
  ] as const)('%s → %s', (_, patch, verdict) => {
    expect(verdictOf({ ...base, ...patch }).verdict).toBe(verdict)
  })

  it('says why', () => {
    expect(verdictOf({ ...base, agentLinked: true, agentId: '7', agentStillControlled: false }).reasons).toContain(
      'linked to ERC-8004 agent #7, no longer controlled by this wallet',
    )
  })
})

describe('check', () => {
  const logs = [
    log('NameClaimed', { holder: W, labelhash: '0xaa', label: 'luna-trader' }, 100n),
    log('Paid', { from: P1, to: W, labelhash: '0xaa', amount: 1n, memo: '', fromHolder: true }, 120n),
    log('PaidToken', { from: P1, to: W, labelhash: '0xaa', token: P2, amount: 1n, memo: '', fromHolder: true }, 130n),
    log('Paid', { from: P2, to: W, labelhash: '0xaa', amount: 1n, memo: '', fromHolder: false }, 140n),
    log('Paid', { from: W, to: P1, labelhash: '0xbb', amount: 1n, memo: '', fromHolder: true }, 150n),
    // Paying your own name is not a receipt.
    log('Paid', { from: W.toLowerCase(), to: W, labelhash: '0xaa', amount: 1n, memo: '', fromHolder: true }, 160n),
    log('PaidToken', { from: W, to: W, labelhash: '0xaa', token: P2, amount: 1n, memo: '', fromHolder: true }, 170n),
  ]
  const reads = {
    resolve: ([label]: readonly unknown[]) => (label === 'luna-trader' ? [W, true, 7n, true] : [zeroAddress, false, 0n, false]),
    check: () => [true, 'luna-trader', true, 7n, true, true],
  }

  it('by name: on-chain facts plus payment counts from logs', async () => {
    const r = await check({ name: 'Luna-Trader.universe.eth' }, fakeDeps({ reads, logs }))
    expect(r).toMatchObject({
      query: 'Luna-Trader.universe.eth',
      address: W,
      label: 'luna-trader',
      name: 'luna-trader.universe.eth',
      holdsAgentId: true,
      verified: true,
      agentLinked: true,
      agentId: '7',
      agentStillControlled: true,
      checkedIn: true,
      paymentsReceived: 3,
      distinctPayers: 2,
      distinctHolderPayers: 1,
      firstSeen: 100,
      verdict: 'verified',
    })
  })

  it('by address, lowercase in', async () => {
    const r = await check({ address: W.toLowerCase() }, fakeDeps({ reads, logs }))
    expect([r.address, r.verdict]).toEqual([W, 'verified'])
  })

  it('an unclaimed name is unknown, without a check read', async () => {
    const r = await check({ name: 'nobody-here' }, fakeDeps({ reads: { resolve: reads.resolve } }))
    expect([r.address, r.verdict, r.reasons]).toEqual([null, 'unknown', ['nobody-here.universe.eth is not claimed on BNB Chain']])
  })

  it('a wallet that never interacted and holds nothing is unknown', async () => {
    const r = await check({ address: P2 }, fakeDeps({ reads: { check: () => [false, '', false, 0n, false, false] } }))
    expect([r.verdict, r.agentId, r.firstSeen, r.name]).toEqual(['unknown', null, null, null])
  })

  it.each([[{ name: 'luna.ai' }], [{ address: 'someone.ai' }], [{ name: 'x', address: 'bob.AI.' }]])('refuses .ai: %j', async (q) => {
    await expect(check(q, fakeDeps({ reads }))).rejects.toMatchObject({ status: 400, message: AI_REFUSAL })
  })

  it('refuses a bad address and a missing query', async () => {
    await expect(check({ address: '0xnope' }, fakeDeps({ reads }))).rejects.toMatchObject({ status: 400 })
    await expect(check({}, fakeDeps({ reads }))).rejects.toMatchObject({ status: 400 })
    // An address passed as a name is never resolved as a label.
    await expect(check({ name: W }, fakeDeps({ reads }))).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/never starts with 0x/) })
  })
})
