import { formatUnits, isAddress, parseUnits, type Address } from 'viem'
import { LIMIT_TOKENS, NATIVE, type EnforcedLimit, type EnforcedResult } from '@/lib/bsc/safe'

export type TreasuryProps = { agentId: string; owner: string; agentWallet: string; name: string }
export const symbols = ['USDT', 'USDC', 'BNB'] as const
export type Symbol = typeof symbols[number]
export const same = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.toLowerCase() === b.toLowerCase()
export const utc = (seconds: number) => new Date(seconds * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC')
export const errorText = (error: unknown) => error instanceof Error ? ((error as { shortMessage?: string }).shortMessage ?? error.message) : 'The request failed. Try again.'
export function amountInput(value: string, decimals = 18): bigint {
  if (!new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`).test(value)) throw new Error(`Enter an amount with no more than ${decimals} decimal places.`)
  const amount = parseUnits(value, decimals)
  if (amount >= 2n ** 96n) throw new Error('This amount is above the allowance contract limit.')
  return amount
}
export function aboveSanityMaximum(token: Address, amount: bigint): boolean {
  return amount > parseUnits(same(token, NATIVE) ? '0.05' : '1000', 18)
}
export function setupStep(state: EnforcedResult) {
  if (state.status === 'unavailable') return 'unavailable'
  if (state.status === 'none') return 'none'
  if (!state.delegates.some((key) => key.limits.length)) return 'safe-only'
  return state.moduleEnabled ? 'ready' : 'module-off'
}
export function ownerGate(state: EnforcedResult, account: string | null | undefined, registryOwner: string): boolean {
  return state.status === 'none' ? same(account, registryOwner) : state.status === 'ok' && state.threshold === 1 && state.owners.length === 1 && state.owners.some((owner) => same(owner, account))
}
export function periodText(minutes: number): string {
  return minutes === 0 ? 'one time, no reset' : minutes === 1440 ? '1 day' : minutes === 10080 ? '1 week' : `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
}
export function limitText(limit: EnforcedLimit, enabled = true): string {
  return `${limit.spentExact} of ${limit.amountExact} ${limit.token} spent · ${enabled ? limit.leftExact : '0'} left${enabled ? '' : ' while spending is off'} · ${limit.nextResetAt === null ? 'no reset' : `resets ${utc(limit.nextResetAt)}`}`
}
export function percentSpent(limit: EnforcedLimit): number {
  const amount = parseUnits(limit.amountExact, limit.decimals), spent = parseUnits(limit.spentExact, limit.decimals)
  return amount === 0n ? 0 : Number((spent > amount ? amount : spent) * 100n / amount)
}
export function spendingKey(value: string, owners: readonly string[]): Address {
  if (!isAddress(value, { strict: false }) || same(value, NATIVE)) throw new Error('Enter a non-zero spending key address.')
  if (owners.some((owner) => same(owner, value))) throw new Error("Keep the treasury owner and the agent's spending key apart.")
  return value as Address
}
export function suggestedDeposit(state: EnforcedResult, symbol: Symbol): string {
  const limit = state.status === 'ok' ? (state.delegates.find((key) => key.isAgentWallet) ?? state.delegates[0])?.limits.find((limit) => same(limit.tokenAddress, LIMIT_TOKENS[symbol])) : undefined
  return limit ? formatUnits(parseUnits(limit.amountExact, 18) * 3n, 18) : ''
}
