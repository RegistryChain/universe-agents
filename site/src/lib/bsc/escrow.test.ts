import { describe, expect, it } from 'vitest'
import { decodeFunctionData, encodeAbiParameters, encodeEventTopics, erc20Abi, parseUnits, zeroAddress, zeroHash, type Address, type Hex, type Log } from 'viem'

import { orderHash, type WorkOrder } from '../agreement'
import { APEX, commerceAbi, policyAbi, routerAbi } from './apex'
import { USDC, USDT } from './config'
import { approveCall, budgetCall, canResumeFunding, cancelCall, createJobCall, disputeCall, escrowPlan, fundCall, fundingCall, jobIdFromReceipt, jobView, matchesOrder, nextFundingStep, refundCall, registerCall, sameAddress, settleCall, submitCall, usesRouter, type EscrowJob, type EscrowPlan } from './escrow'

const provider = '0x1111111111111111111111111111111111111111' as Address
const client = '0x2222222222222222222222222222222222222222' as Address
const stranger = '0x3333333333333333333333333333333333333333' as Address
const timestamp = (s: string) => BigInt(Date.parse(s) / 1000)
const now = timestamp('2026-12-09T12:00:00Z')
const window = 604800n
const order: WorkOrder = {
  version: 1, chainId: 56, agentId: '42', provider, client,
  scope: 'Deliver a review of the public API and a written report.',
  price: { amount: '12.000000000000000001', token: 'USDT' }, deadline: '2026-12-31', createdAt: '2026-12-09T12:00:00.000Z',
}
function planFor(value: WorkOrder = order, at = now): EscrowPlan {
  const result = escrowPlan(value, at)
  expect(typeof result).not.toBe('string')
  return result as EscrowPlan
}
const plan = planFor()
const job: EscrowJob = { id: 42n, client, provider, evaluator: APEX.router, description: plan.description, budget: plan.amount, expiredAt: plan.expiredAt, status: 0, hook: APEX.router, submittedAt: 0n, deliverable: zeroHash }

describe('escrowPlan', () => {
  it('uses an exact 18-decimal bigint amount and commits only the work order hash', () => {
    expect(plan).toEqual({ token: USDT, tokenSymbol: 'USDT', amount: 12000000000000000001n, expiredAt: timestamp('2027-01-08T23:59:59Z'), description: `openagent:wo:${orderHash(order)}`, client, provider })
    expect(plan.description).not.toContain(order.scope)
    expect(planFor({ ...order, price: { amount: '0.000000000000000001', token: 'USDC' } })).toMatchObject({ token: USDC, tokenSymbol: 'USDC', amount: 1n })
  })
  it('refuses BNB and malformed orders in plain English', () => {
    expect(escrowPlan({ ...order, price: { amount: '1', token: 'BNB' } }, now)).toBe("BNB Chain's escrow takes USDT or USDC, not BNB.")
    expect(escrowPlan({ ...order, deadline: '2026-02-30' }, now)).toMatch(/deadline/)
  })
  it('uses the end of the UTC deadline day and eight days, including across a year boundary', () => {
    const edge = timestamp('2026-12-31T23:59:59Z')
    expect(planFor(order, edge).expiredAt).toBe(edge + 8n * 86400n)
    expect(escrowPlan(order, edge + 1n)).toMatch(/already passed/)
    expect(escrowPlan(order, plan.expiredAt - 300n)).toMatch(/already passed|five minutes/)
    expect(escrowPlan(order, plan.expiredAt - 1n)).toMatch(/already passed|five minutes/)
  })
  it('refuses expiry beyond 365 days, allowing the exact boundary', () => {
    expect(planFor(order, plan.expiredAt - 365n * 86400n).expiredAt).toBe(plan.expiredAt)
    expect(escrowPlan(order, plan.expiredAt - 365n * 86400n - 1n)).toMatch(/365 days/)
  })
})

describe('call encoding', () => {
  const amount = parseUnits('12.000000000000000001', 18)
  const hash = `0x${'ab'.repeat(32)}` as Hex
  const cases = [
    ['approve', approveCall(USDT, amount), USDT, erc20Abi, [APEX.commerce, amount]],
    ['createJobWithToken', createJobCall(plan), APEX.commerce, commerceAbi, [provider, APEX.router, plan.expiredAt, plan.description, APEX.router, USDT]],
    ['registerJob', registerCall(42n), APEX.router, routerAbi, [42n, APEX.policy]],
    ['setBudget', budgetCall(42n, amount), APEX.commerce, commerceAbi, [42n, amount, '0x']],
    ['fund', fundCall(42n, amount), APEX.commerce, commerceAbi, [42n, amount, '0x']],
    ['submit', submitCall(42n, hash), APEX.commerce, commerceAbi, [42n, hash, '0x']],
    ['dispute', disputeCall(42n), APEX.policy, policyAbi, [42n]],
    ['settle', settleCall(42n), APEX.router, routerAbi, [42n, '0x']],
    ['claimRefund', refundCall(42n), APEX.commerce, commerceAbi, [42n]],
    ['reject', cancelCall(42n), APEX.commerce, commerceAbi, [42n, zeroHash, '0x']],
  ] as const
  it.each(cases)('encodes %s with the exact destination and arguments', (functionName, call, to, abi, args) => {
    expect(call.to).toBe(to)
    expect(decodeFunctionData({ abi, data: call.data })).toEqual({ functionName, args })
  })
  it('approves the requested token and exact amount, including one wei', () => {
    expect(approveCall(USDC, 1n).to).toBe(USDC)
    expect(decodeFunctionData({ abi: erc20Abi, data: approveCall(USDC, 1n).data }).args).toEqual([APEX.commerce, 1n])
  })
})

describe('nextFundingStep', () => {
  it('resumes in policy → budget → exact approval → funding order', () => {
    const state = { job: { ...job, budget: 0n }, policy: zeroAddress, allowance: 0n, plan }
    expect(nextFundingStep(state)).toBe('register')
    expect(nextFundingStep({ ...state, policy: APEX.policy })).toBe('budget')
    expect(nextFundingStep({ ...state, job, policy: APEX.policy })).toBe('approve')
    expect(nextFundingStep({ ...state, job, policy: APEX.policy, allowance: plan.amount - 1n })).toBe('approve')
    expect(nextFundingStep({ ...state, job, policy: APEX.policy, allowance: plan.amount })).toBe('fund')
    expect(nextFundingStep({ ...state, job, policy: APEX.policy, allowance: plan.amount + 1n })).toBe('fund')
    expect(nextFundingStep({ ...state, job: { ...job, budget: plan.amount + 1n }, policy: APEX.policy, allowance: plan.amount })).toBe('budget')
  })
})

describe('matchesOrder', () => {
  it('requires every signed field, the router and the exact expiry', () => {
    expect(matchesOrder(job, USDT, plan)).toBe(true)
    const changes: Partial<EscrowJob>[] = [
      { description: `openagent:wo:${zeroHash}` }, { provider: stranger }, { client: stranger },
      { budget: plan.amount + 1n }, { evaluator: stranger }, { hook: stranger }, { expiredAt: plan.expiredAt + 1n },
    ]
    for (const change of changes) expect(matchesOrder({ ...job, ...change }, USDT, plan)).toBe(false)
    expect(matchesOrder(job, USDC, plan)).toBe(false)
    expect(matchesOrder({ ...job, evaluator: APEX.router.toLowerCase() as Address }, USDT.toLowerCase() as Address, plan)).toBe(true)
  })
  it('compares wallet addresses without case and never treats a missing wallet as equal', () => {
    expect(sameAddress(undefined, client)).toBe(false)
    expect(sameAddress(null, client)).toBe(false)
    expect(sameAddress(APEX.router.toLowerCase(), APEX.router)).toBe(true)
  })
})

describe('jobView', () => {
  it('reports statuses, hash marker, token and open-job permissions', () => {
    const view = jobView(job, USDT, now, window, 0)
    expect(view).toMatchObject({ status: 'Open', token: USDT, openAgentOrder: true, lastSubmitAt: plan.expiredAt - window, refundAt: plan.expiredAt, disputeEndsAt: null, verdict: 'Pending', client: { fund: true, cancel: true, dispute: false }, provider: { submit: false }, anyone: { settle: false, refund: false } })
    for (const [status, name] of ['Open', 'Funded', 'Submitted', 'Completed', 'Rejected', 'Expired'].entries()) expect(jobView({ ...job, status }, USDT, now, window, null).status).toBe(name)
    expect(jobView({ ...job, status: 99, description: 'openagent:wo:bogus' }, USDT, now, window, 99)).toMatchObject({ status: 'Unknown', openAgentOrder: false, verdict: null })
    expect(jobView(job, USDT, job.expiredAt, window, null).client.fund).toBe(false)
  })
  it('allows provider submission through the exact last second and refunds at expiry', () => {
    const funded = { ...job, status: 1 }
    expect(jobView(funded, USDT, job.expiredAt - window, window, 0).provider.submit).toBe(true)
    expect(jobView(funded, USDT, job.expiredAt - window + 1n, window, 0).provider.submit).toBe(false)
    expect(jobView(funded, USDT, job.expiredAt - 1n, window, 0).anyone.refund).toBe(false)
    expect(jobView(funded, USDT, job.expiredAt, window, 0).anyone.refund).toBe(true)
  })
  it('closes disputes exactly when settlement opens and reports the actual submission-based window', () => {
    const submittedAt = job.expiredAt - window - 86400n
    const submitted = { ...job, status: 2, submittedAt }
    const ends = submittedAt + window
    expect(jobView(submitted, USDT, ends - 1n, window, 0)).toMatchObject({ disputeEndsAt: ends, client: { dispute: true }, anyone: { settle: false } })
    expect(jobView(submitted, USDT, ends, window, 1)).toMatchObject({ verdict: 'Approve', client: { dispute: false }, anyone: { settle: true, refund: false } })
    expect(jobView(submitted, USDT, ends, window, 2)).toMatchObject({ verdict: 'Reject', anyone: { settle: true } })
    expect(jobView(submitted, USDT, ends, window, 0).anyone.settle).toBe(false)
    expect(jobView(submitted, USDT, ends, window, null).verdict).toBeNull()
    expect(jobView(submitted, USDT, job.expiredAt, window, 1).anyone.refund).toBe(true)
  })
  it('offers no money actions for terminal states or a foreign router', () => {
    for (const status of [3, 4, 5, 99]) {
      const view = jobView({ ...job, status }, USDT, job.expiredAt, window, 1)
      expect([...Object.values(view.client), ...Object.values(view.provider), ...Object.values(view.anyone)].some(Boolean)).toBe(false)
    }
    for (const change of [{ hook: stranger }, { evaluator: stranger }]) {
      const view = jobView({ ...job, ...change, status: 2, submittedAt: now }, USDT, job.expiredAt, window, 1)
      expect([...Object.values(view.client), ...Object.values(view.provider), ...Object.values(view.anyone)].some(Boolean)).toBe(false)
    }
  })
})

describe('jobIdFromReceipt', () => {
  const topics = encodeEventTopics({ abi: commerceAbi, eventName: 'JobCreated', args: { jobId: 42n, client, provider } }) as Log['topics']
  const data = encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }, { type: 'address' }], [APEX.router, plan.expiredAt, APEX.router])
  const log = { address: APEX.commerce, topics, data }
  it('reads only a JobCreated emitted by the commerce address', () => {
    expect(jobIdFromReceipt([log])).toBe(42n)
    expect(jobIdFromReceipt([{ ...log, address: stranger }])).toBeNull()
    expect(jobIdFromReceipt([{ ...log, address: stranger }, log])).toBe(42n)
    expect(jobIdFromReceipt([{ ...log, address: APEX.commerce.toLowerCase() as Address }])).toBe(42n)
  })
  it('ignores empty, unrelated and malformed logs', () => {
    expect(jobIdFromReceipt([])).toBeNull()
    expect(jobIdFromReceipt([{ ...log, topics: [], data: '0x' }])).toBeNull()
    expect(jobIdFromReceipt([{ ...log, data: '0x' }, log])).toBe(42n)
  })
})


describe('funding recovery guards', () => {
  it('allows repairing only the budget of a matching open job with the expected or unset policy', () => {
    const state = { job, token: USDT, policy: APEX.policy }
    expect(canResumeFunding(state, plan)).toBe(true)
    expect(canResumeFunding({ ...state, job: { ...job, budget: 0n }, policy: zeroAddress }, plan)).toBe(true)
    expect(canResumeFunding({ ...state, policy: stranger }, plan)).toBe(false)
    expect(canResumeFunding({ ...state, token: USDC }, plan)).toBe(false)
    for (const change of [{ status: 1 }, { provider: stranger }, { client: stranger }, { hook: stranger }, { evaluator: stranger }, { description: 'other' }, { expiredAt: job.expiredAt + 1n }]) {
      expect(canResumeFunding({ ...state, job: { ...job, ...change } }, plan)).toBe(false)
    }
  })
  it('selects each already-tested encoder for the next funding step', () => {
    expect(fundingCall('register', job.id, plan)).toEqual(registerCall(job.id))
    expect(fundingCall('budget', job.id, plan)).toEqual(budgetCall(job.id, plan.amount))
    expect(fundingCall('approve', job.id, plan)).toEqual(approveCall(plan.token, plan.amount))
    expect(fundingCall('fund', job.id, plan)).toEqual(fundCall(job.id, plan.amount))
  })
  it('requires the router for both evaluator and hook', () => {
    expect(usesRouter(job)).toBe(true)
    expect(usesRouter({ ...job, evaluator: stranger })).toBe(false)
    expect(usesRouter({ ...job, hook: stranger })).toBe(false)
  })
})
