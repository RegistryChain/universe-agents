import { getAddress, hashTypedData, keccak256, recoverTypedDataAddress, toBytes, zeroAddress } from 'viem'
import { describe, expect, it } from 'vitest'

import { fakeDeps, vector } from './fake'
import { AI_REFUSAL, respond } from './input'
import { claimTypedData, permit } from './permit'

const holder = getAddress(vector.holder)
const free = { holderOf: () => zeroAddress, balanceOf: () => 1n, labelOf: () => '' }

describe('permit', () => {
  it('signs the shared vector: digest and signature match, and it recovers to the signer', async () => {
    const deps = fakeDeps({ reads: free })
    const p = await permit({ label: 'Luna-Trader', holder: holder.toLowerCase() }, deps)
    expect(p).toEqual({ label: vector.label, holder, deadline: vector.deadline, signature: vector.signature, contract: getAddress(vector.contract), chainId: 56 })
    const typed = claimTypedData(p.contract, { holder, label: p.label, deadline: BigInt(p.deadline) })
    expect(hashTypedData(typed)).toBe(vector.digest)
    expect(await recoverTypedDataAddress({ ...typed, signature: p.signature })).toBe(vector.signer)
  })

  it('reads holderOf with the labelhash and checks the gateway in order', async () => {
    let asked: unknown
    const deps = fakeDeps({ reads: { ...free, holderOf: ([hash]) => ((asked = hash), zeroAddress) } })
    await permit({ label: 'luna-trader', holder }, deps)
    expect(asked).toBe(keccak256(toBytes('luna-trader')))
    expect(deps.gatewayCalls).toEqual(['/claim/reserved/luna-trader', '/agents/luna-trader.universe.eth'])
  })

  it('reads the Ethereum subregistry by labelhash; a rental past its grace is free again', async () => {
    let asked: bigint | undefined
    const getExpiry = (id: bigint) => ((asked = id), BigInt(vector.now - 29 * 86_400))
    await expect(permit({ label: 'luna-trader', holder }, fakeDeps({ reads: free, getExpiry }))).resolves.toMatchObject({ label: 'luna-trader' })
    expect(asked).toBe(BigInt(keccak256(toBytes('luna-trader'))))
  })

  const refusals: [string, Parameters<typeof fakeDeps>[0], { label?: unknown; holder?: unknown }, number, RegExp][] = [
    ['no signer key', { reads: free, signerKey: null }, { label: 'luna-trader', holder }, 503, /signer is not set/],
    ['.ai label', { reads: free }, { label: 'luna.ai', holder }, 400, new RegExp(AI_REFUSAL)],
    ['.ai holder', { reads: free }, { label: 'luna-trader', holder: 'luna.AI' }, 400, new RegExp(AI_REFUSAL)],
    ['label rule', { reads: free }, { label: 'abc', holder }, 400, /5 to 63/],
    ['hyphen at the end', { reads: free }, { label: 'luna-', holder }, 400, /5 to 63/],
    ['label shaped like an address', { reads: free }, { label: '0x6B0947c7751367c8Fe8e79f665dC27839E0812c7', holder }, 400, /never starts with 0x/],
    ['bad holder', { reads: free }, { label: 'luna-trader', holder: '0x123' }, 400, /holder must be a 0x address/],
    ['reserved', { reads: free, gateway: { '/claim/reserved/luna-trader': { status: 200, body: { reserved: 'brand', message: 'held for the brand' } } } }, { label: 'luna-trader', holder }, 409, /held for the brand/],
    ['gateway down (reserved)', { reads: free, gateway: { '/claim/reserved/luna-trader': 0 } }, { label: 'luna-trader', holder }, 503, /gateway is not answering/],
    ['gateway 500 (reserved)', { reads: free, gateway: { '/claim/reserved/luna-trader': 500 } }, { label: 'luna-trader', holder }, 503, /gateway is not answering/],
    ['claimed on chain', { reads: { ...free, holderOf: () => holder } }, { label: 'luna-trader', holder }, 409, /already claimed on BNB Chain/],
    ['taken on Ethereum', { reads: free, gateway: { '/agents/luna-trader.universe.eth': 200 } }, { label: 'luna-trader', holder }, 409, /already an agent's name on Ethereum/],
    ['gateway down (Ethereum)', { reads: free, gateway: { '/agents/luna-trader.universe.eth': 502 } }, { label: 'luna-trader', holder }, 503, /gateway is not answering/],
    ['rented on Ethereum', { reads: free, getExpiry: () => BigInt(vector.now + 86_400) }, { label: 'luna-trader', holder }, 409, /already rented on Ethereum/],
    ['rented on Ethereum, expired but in grace', { reads: free, getExpiry: () => BigInt(vector.now - 86_400) }, { label: 'luna-trader', holder }, 409, /already rented on Ethereum/],
    ['Ethereum down', { reads: free, getExpiry: () => Promise.reject(new Error('timeout')) }, { label: 'luna-trader', holder }, 503, /Ethereum is not answering/],
    ['no Agent ID', { reads: { ...free, balanceOf: () => 0n } }, { label: 'luna-trader', holder }, 403, /does not hold an Agent ID/],
    ['wallet already has a name', { reads: { ...free, labelOf: () => 'other-name' } }, { label: 'luna-trader', holder }, 409, /already holds other-name\.universe\.eth/],
  ]
  for (const [what, o, input, status, message] of refusals) {
    it(`refuses: ${what}`, async () => {
      await expect(permit(input, fakeDeps(o))).rejects.toMatchObject({ status, message: expect.stringMatching(message) })
    })
  }

  it('respond: .ai refused first, 503 before deploy, Refusal as its status, other errors as 502', async () => {
    const early = await respond(async () => ({}), ['foo.ai'], null)
    expect([early.status, (await early.json()).message]).toEqual([400, AI_REFUSAL])
    const pending = await respond(async () => ({}), [], null)
    expect(pending.status).toBe(503)
    expect(await pending.json()).toEqual({ message: 'contract not deployed yet' })
    const refused = await respond((d) => permit({ label: 'x.ai', holder }, d), [], fakeDeps({ reads: free }))
    expect([refused.status, (await refused.json()).message]).toEqual([400, AI_REFUSAL])
    const broken = await respond((d) => permit({ label: 'luna-trader', holder }, d), [], fakeDeps())
    expect(broken.status).toBe(502)
  })
})
