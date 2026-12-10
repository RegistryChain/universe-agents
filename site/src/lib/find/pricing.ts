export const PLANS = {
  anonymous: { callsPerMinute: 10, sitePoolPerDay: 500, perResourcePerDay: 30 },
  wallet: { callsPerDay: 50, perResourcePerDay: 30 },
} as const
export const FIND_PER_MINUTE = 6
export const FEES = { find: null, inspect: null, call: null }
export const NOTICE = 'Free during launch.'
export const CALL_LABEL = FEES.call === null ? `Call it · ${NOTICE.toLowerCase().replace(/\.$/, '')}` : 'Call it'
export function entitlement(callerHash: string | null) {
  return callerHash === null ? PLANS.anonymous : PLANS.wallet
}
