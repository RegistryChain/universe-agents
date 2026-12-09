import { decodeEventLog, encodeFunctionData, erc20Abi, parseUnits, zeroAddress, zeroHash, type Address, type Hex, type Log } from 'viem'

import { orderHash, validateOrder, type WorkOrder } from '../agreement'
import { APEX, commerceAbi, JOB_STATUS, policyAbi, routerAbi } from './apex'
import { USDC, USDT } from './config'

const DAY = 86_400n
export const sameAddress = (a: string | null | undefined, b: string) => a?.toLowerCase() === b.toLowerCase()
export type EscrowPlan = {
  token: Address; tokenSymbol: 'USDT' | 'USDC'; amount: bigint; expiredAt: bigint; description: string
  // Retain the signed parties so matchesOrder never depends on the connected wallet.
  provider: Address; client: Address
}
export type EscrowJob = {
  id: bigint; client: Address; provider: Address; evaluator: Address; description: string
  budget: bigint; expiredAt: bigint; status: number; hook: Address; submittedAt: bigint; deliverable: Hex
}

/** now is Unix seconds, not milliseconds. Errors are suitable for display. */
export function escrowPlan(order: WorkOrder, now: bigint): EscrowPlan | string {
  try { validateOrder(order) } catch (error) { return error instanceof Error ? error.message : 'The work order is not valid.' }
  if (order.price.token === 'BNB') return "BNB Chain's escrow takes USDT or USDC, not BNB."
  const deadline = BigInt(Date.parse(`${order.deadline}T23:59:59.000Z`) / 1000)
  const expiredAt = deadline + 8n * DAY
  if (deadline < now) return 'The work order deadline has already passed.'
  if (expiredAt <= now + 300n) return 'The refund date must be more than five minutes ahead.'
  if (expiredAt > now + 365n * DAY) return 'The refund date must be no more than 365 days ahead.'
  return {
    token: order.price.token === 'USDT' ? USDT : USDC, tokenSymbol: order.price.token,
    amount: parseUnits(order.price.amount, 18), expiredAt, description: `openagent:wo:${orderHash(order)}`,
    provider: order.provider, client: order.client,
  }
}

export type EscrowCall = { to: Address; data: Hex }
export const approveCall = (token: Address, amount: bigint): EscrowCall => ({ to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [APEX.commerce, amount] }) })
export const createJobCall = (plan: EscrowPlan): EscrowCall => ({ to: APEX.commerce, data: encodeFunctionData({ abi: commerceAbi, functionName: 'createJobWithToken', args: [plan.provider, APEX.router, plan.expiredAt, plan.description, APEX.router, plan.token] }) })
export const registerCall = (id: bigint): EscrowCall => ({ to: APEX.router, data: encodeFunctionData({ abi: routerAbi, functionName: 'registerJob', args: [id, APEX.policy] }) })
export const budgetCall = (id: bigint, amount: bigint): EscrowCall => ({ to: APEX.commerce, data: encodeFunctionData({ abi: commerceAbi, functionName: 'setBudget', args: [id, amount, '0x'] }) })
export const fundCall = (id: bigint, amount: bigint): EscrowCall => ({ to: APEX.commerce, data: encodeFunctionData({ abi: commerceAbi, functionName: 'fund', args: [id, amount, '0x'] }) })
export const submitCall = (id: bigint, hash: Hex): EscrowCall => ({ to: APEX.commerce, data: encodeFunctionData({ abi: commerceAbi, functionName: 'submit', args: [id, hash, '0x'] }) })
export const disputeCall = (id: bigint): EscrowCall => ({ to: APEX.policy, data: encodeFunctionData({ abi: policyAbi, functionName: 'dispute', args: [id] }) })
export const settleCall = (id: bigint): EscrowCall => ({ to: APEX.router, data: encodeFunctionData({ abi: routerAbi, functionName: 'settle', args: [id, '0x'] }) })
export const refundCall = (id: bigint): EscrowCall => ({ to: APEX.commerce, data: encodeFunctionData({ abi: commerceAbi, functionName: 'claimRefund', args: [id] }) })
export const cancelCall = (id: bigint): EscrowCall => ({ to: APEX.commerce, data: encodeFunctionData({ abi: commerceAbi, functionName: 'reject', args: [id, zeroHash, '0x'] }) })

export type FundingStep = 'register' | 'budget' | 'approve' | 'fund'
export function fundingCall(step: FundingStep, id: bigint, plan: EscrowPlan): EscrowCall {
  if (step === 'register') return registerCall(id)
  if (step === 'budget') return budgetCall(id, plan.amount)
  if (step === 'approve') return approveCall(plan.token, plan.amount)
  return fundCall(id, plan.amount)
}

export const usesRouter = (job: EscrowJob): boolean => sameAddress(job.evaluator, APEX.router) && sameAddress(job.hook, APEX.router)

/** Budget is the one signed field that this flow can repair before funding. */
export function canResumeFunding(state: { job: EscrowJob; token: Address; policy: Address }, plan: EscrowPlan): boolean {
  return state.job.status === 0 && (sameAddress(state.policy, APEX.policy) || sameAddress(state.policy, zeroAddress))
    && matchesOrder({ ...state.job, budget: plan.amount }, state.token, plan)
}

export function nextFundingStep({ job, policy, allowance, plan }: { job: EscrowJob; policy: Address; allowance: bigint; plan: EscrowPlan }): FundingStep {
  if (sameAddress(policy, zeroAddress)) return 'register'
  if (job.budget !== plan.amount) return 'budget'
  if (allowance < plan.amount) return 'approve'
  return 'fund'
}

export function matchesOrder(job: EscrowJob, token: Address, plan: EscrowPlan): boolean {
  return job.description === plan.description && sameAddress(job.provider, plan.provider) && sameAddress(job.client, plan.client)
    && sameAddress(token, plan.token) && job.budget === plan.amount && usesRouter(job)
    // A different expiry changes the signed order's effective delivery and refund dates.
    && job.expiredAt === plan.expiredAt
}

export function jobView(job: EscrowJob, token: Address, now: bigint, disputeWindow: bigint, verdict: number | null) {
  const lastSubmitAt = job.expiredAt - disputeWindow
  const disputeEndsAt = job.submittedAt > 0n ? job.submittedAt + disputeWindow : null
  const router = usesRouter(job)
  return {
    status: JOB_STATUS[job.status] ?? 'Unknown', token,
    lastSubmitAt, disputeEndsAt, refundAt: job.expiredAt,
    openAgentOrder: /^openagent:wo:0x[0-9a-fA-F]{64}$/.test(job.description),
    // Confirmed in bnb-chain/apex-contracts/contracts/IPolicy.sol and OptimisticPolicy.sol (2026-12-09):
    // VERDICT_PENDING = 0; VERDICT_APPROVE = 1; VERDICT_REJECT = 2.
    verdict: verdict === null ? null : (['Pending', 'Approve', 'Reject'] as const)[verdict] ?? null,
    client: {
      fund: router && job.status === 0 && now < job.expiredAt,
      cancel: router && job.status === 0,
      dispute: router && job.status === 2 && disputeEndsAt !== null && now >= job.submittedAt && now < disputeEndsAt,
    },
    provider: { submit: router && job.status === 1 && now <= lastSubmitAt && now < job.expiredAt },
    anyone: {
      settle: router && job.status === 2 && disputeEndsAt !== null && now >= disputeEndsAt && (verdict === 1 || verdict === 2),
      refund: router && (job.status === 1 || job.status === 2) && now >= job.expiredAt,
    },
  }
}

export function jobIdFromReceipt(logs: readonly Pick<Log, 'address' | 'data' | 'topics'>[]): bigint | null {
  for (const log of logs) {
    if (!sameAddress(log.address, APEX.commerce)) continue
    try {
      const decoded = decodeEventLog({ abi: commerceAbi, eventName: 'JobCreated', data: log.data, topics: log.topics })
      return decoded.args.jobId
    } catch { /* Ignore unrelated or malformed logs, even from the commerce contract. */ }
  }
  return null
}
