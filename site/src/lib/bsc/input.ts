import { getAddress, isAddress, parseUnits, type Address } from 'viem'

import { serverDeps, TOKENS, type Deps } from './config'

/** Exports Refusal, respond (route wrapper), AI_REFUSAL, refuseAi, parseLabel, parseAddress, parseUint, parseAmount, parseToken, bytes, NAME_SUFFIX. */
export class Refusal extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

export const NAME_SUFFIX = '.universe.eth'
export const AI_REFUSAL = 'Agent ID names are not looked up'

/** Any input ending in `.ai` is refused: we never read, store, accept or resolve Agent ID names. */
export function refuseAi(values: Iterable<unknown>): void {
  for (const v of values) if (typeof v === 'string' && /\.ai\.?$/i.test(v.trim())) throw new Refusal(AI_REFUSAL, 400)
}

/** `Acme-Ops` or `acme-ops.universe.eth` → `acme-ops`; the contract's rule: 5 to 63 of a-z, 0-9, -, no hyphen at either end, no `0x` at the start. */
export function parseLabel(input: unknown): string {
  const value = String(input ?? '').trim().toLowerCase()
  refuseAi([value])
  const label = value.endsWith(NAME_SUFFIX) ? value.slice(0, -NAME_SUFFIX.length) : value
  // An address-shaped label would let a payment meant for that address go to the name's holder.
  if (label.startsWith('0x')) throw new Refusal('a universe label never starts with 0x; pass a wallet address as address, not as a name', 400)
  if (!/^[a-z0-9][a-z0-9-]{3,61}[a-z0-9]$/.test(label)) {
    throw new Refusal('label must be 5 to 63 of a-z, 0-9 and -, with no hyphen at either end', 400)
  }
  return label
}

export function parseAddress(input: unknown, field: string): Address {
  const value = String(input ?? '').trim()
  refuseAi([value])
  if (!isAddress(value)) throw new Refusal(`${field} must be a 0x address`, 400)
  return getAddress(value)
}

export function parseUint(input: unknown, field: string): bigint {
  const value = String(input ?? '').trim()
  if (!/^\d{1,78}$/.test(value) || BigInt(value) >= 2n ** 256n) throw new Refusal(`${field} must be a whole number`, 400)
  return BigInt(value)
}

/** A decimal amount in whole coins or tokens (`0.5`), as 18-decimal base units; must be above zero. */
export function parseAmount(input: unknown): bigint {
  const value = String(input ?? '').trim()
  const amount = /^\d{1,30}(\.\d{1,18})?$/.test(value) ? parseUnits(value, 18) : 0n
  if (amount === 0n) throw new Refusal('amount must be a number above zero in whole units, like 0.5', 400)
  return amount
}

export function parseToken(input: unknown): Address {
  const token = parseAddress(input, 'token')
  if (!TOKENS[token]) throw new Refusal(`token must be USDT (${Object.keys(TOKENS)[0]}) or USDC (${Object.keys(TOKENS)[1]}) on BNB Chain`, 400)
  return token
}

export const bytes = (s: string) => new TextEncoder().encode(s).length

/** Runs a route: `inputs` ending in .ai refused first (even before deploy), then 503 before the contract is deployed, a Refusal as its own status, anything else as 502. */
export async function respond(run: (deps: Deps) => Promise<unknown>, inputs: Iterable<unknown> = [], deps = serverDeps()): Promise<Response> {
  try {
    refuseAi(inputs)
    if (!deps) return Response.json({ message: 'contract not deployed yet' }, { status: 503 })
    return Response.json(await run(deps))
  } catch (e) {
    if (e instanceof Refusal) return Response.json({ message: e.message }, { status: e.status })
    console.error(e)
    return Response.json({ message: 'BNB Chain is not answering right now, try again shortly' }, { status: 502 })
  }
}
