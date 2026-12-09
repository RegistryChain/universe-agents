/**
 * Why the connected wallet cannot claim this name's page, or null when it can. `held` is the wallet's own name in the
 * Agent ID registry ("" when it has none); the contract enforces the same rule, this only saves a failed transaction.
 */
export function claimBlocker(held: string, handle: string): null | string {
  if (held === handle) return null
  return held
    ? `This wallet holds ${held}.ai, not ${handle}.ai. Open ${held}.ai to claim its page.`
    : `This wallet does not hold ${handle}.ai. Connect the wallet that holds it, or use one of the ways below.`
}
