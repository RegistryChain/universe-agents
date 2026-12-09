import { zeroAddress } from 'viem'
import { describe, expect, it } from 'vitest'

import { check, verdictOf, type Facts } from './check'
import { fakeDeps, log } from './fake'

const W = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
const P1 = '0x1111111111111111111111111111111111111111'
const P2 = '0x2222222222222222222222222222222222222222'

const base: Facts = {
  holdsAgentId: true,
  registered: true,
  handle: 'luna',
  claimed: true,
  agentLinked: false,
  agentId: null,
  agentStillControlled: false,
  checkedIn: true,
  paymentsReceived: 0,
  distinctPayers: 0,
  distinctHolderPayers: 0,
  kyc: false,
  verifiedHuman: false,
}

describe('verdictOf', () => {
  it.each([
    ['Agent ID + claimed page', {}, 'verified'],
    ['Agent ID + claimed page + controlled agent', { agentLinked: true, agentId: '7', agentStillControlled: true }, 'verified'],
    ['linked agent no longer controlled', { agentLinked: true, agentId: '7', agentStillControlled: false }, 'unverified'],
    ['claimed but Agent ID lost', { holdsAgentId: false, handle: null }, 'unverified'],
    ['Agent ID but page not claimed', { claimed: false }, 'unverified'],
    ['neither', { holdsAgentId: false, handle: null, claimed: false }, 'unknown'],
  ] as const)('%s → %s', (_, patch, verdict) => {
    expect(verdictOf({ ...base, ...patch }).verdict).toBe(verdict)
  })

  it('says why', () => {
    expect(verdictOf(base).reasons).toContain('no ERC-8004 agent linked to an Agent ID page')
    expect(verdictOf({ ...base, agentLinked: true, agentId: '7', agentStillControlled: false }).reasons).toContain(
      'linked to ERC-8004 agent #7, no longer controlled by this wallet',
    )
  })
})

describe('check', () => {
  const logs = [
    log('NameClaimed', { holder: W, labelhash: '0xaa', label: 'luna' }, 100n),
    log('Paid', { from: P1, to: W, labelhash: '0xaa', amount: 1n, memo: '', fromHolder: true }, 120n),
    log('PaidToken', { from: P1, to: W, labelhash: '0xaa', token: P2, amount: 1n, memo: '', fromHolder: true }, 130n),
    log('Paid', { from: P2, to: W, labelhash: '0xaa', amount: 1n, memo: '', fromHolder: false }, 140n),
    log('Paid', { from: W, to: P1, labelhash: '0xbb', amount: 1n, memo: '', fromHolder: true }, 150n),
    // Paying your own name is not a receipt.
    log('Paid', { from: W.toLowerCase(), to: W, labelhash: '0xaa', amount: 1n, memo: '', fromHolder: true }, 160n),
    log('PaidToken', { from: W, to: W, labelhash: '0xaa', token: P2, amount: 1n, memo: '', fromHolder: true }, 170n),
  ]
  const reads = {
    ownerOfHandle: ([handle]: readonly unknown[]) => handle === 'unclaimed' ? W : zeroAddress,
    resolve: ([handle]: readonly unknown[]) => (handle === 'luna' ? [W, true, 7n, true] : [zeroAddress, false, 0n, false]),
    check: () => [true, 'luna', true, true, 7n, true, true],
  }

  it('by name: on-chain facts plus payment counts from logs', async () => {
    const r = await check({ name: ' Luna.AI ' }, fakeDeps({ reads, logs }))
    expect(r).toMatchObject({
      query: 'Luna.AI',
      address: W,
      handle: 'luna',
      name: 'luna.ai',
      holdsAgentId: true,
      claimed: true,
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

  it('a name whose page is unclaimed is unknown, with no wallet and no check read', async () => {
    const r = await check({ name: 'nobody' }, fakeDeps({ reads: { resolve: reads.resolve, ownerOfHandle: reads.ownerOfHandle } }))
    expect([r.address, r.handle, r.verdict, r.reasons]).toEqual([null, null, 'unknown', ['nobody.ai is not a registered Agent ID name']])
  })

  it('reports an unclaimed registered name without disclosing its wallet', async () => {
    const r = await check({ name: 'unclaimed.ai' }, fakeDeps({ reads }))
    expect(r).toMatchObject({ registered: true, holdsAgentId: null, address: null, handle: null, name: null, verdict: 'unknown' })
    expect(r.reasons).toEqual(['unclaimed.ai is a registered Agent ID name; its holder has not claimed a page here, so nothing else is shown'])
    expect(JSON.stringify(r)).not.toContain(W)
    const unknown = await check({ name: 'nobody' }, fakeDeps({ reads }))
    expect(unknown.registered).toBe(false)
    expect(unknown.holdsAgentId).toBeNull()
  })

  it('adds the xHuman signal and reason without changing the verdict', async () => {
    const r = await check({ address: W }, fakeDeps({ reads: { ...reads, isVerifiedHuman: () => true } }))
    expect(r.verifiedHuman).toBe(true)
    expect(r.reasons).toContain('verified human according to xHuman on BNB Chain')
    expect(r.verdict).toBe('verified')
    expect(verdictOf({ ...base, verifiedHuman: true, holdsAgentId: false, claimed: false }).verdict).toBe('unknown')
    expect((await check({ address: W }, fakeDeps({ reads }))).verifiedHuman).toBe(false)
  })

  it('a holder that has not claimed its page, by address: its handle, unverified', async () => {
    const r = await check({ address: P2 }, fakeDeps({ reads: { check: () => [true, 'quiet', false, false, 0n, false, false] } }))
    expect([r.verdict, r.name, r.claimed, r.verified]).toEqual(['unverified', 'quiet.ai', false, false])
    expect(r.reasons).toContain('has not claimed its page here')
  })

  it('a wallet that never interacted and holds nothing is unknown', async () => {
    const r = await check({ address: P2 }, fakeDeps({ reads: { check: () => [false, '', false, false, 0n, false, false] } }))
    expect([r.verdict, r.agentId, r.firstSeen, r.name]).toEqual(['unknown', null, null, null])
  })

  it('refuses a bad address, a bad name and a missing query', async () => {
    await expect(check({ address: '0xnope' }, fakeDeps({ reads }))).rejects.toMatchObject({ status: 400 })
    await expect(check({}, fakeDeps({ reads }))).rejects.toMatchObject({ status: 400 })
    await expect(check({ name: 'luna-trader.eth' }, fakeDeps({ reads }))).rejects.toMatchObject({ status: 400 })
    // An address passed as a name is never resolved as a handle.
    await expect(check({ name: W }, fakeDeps({ reads }))).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/Agent ID name/) })
  })
})
