import { getAddress, isAddress, parseUnits, type Address } from 'viem'

import { serverDeps, TOKENS, type Deps } from './config'

/** Exports Refusal, respond (route wrapper), parseHandle, nameOf, parseAddress, parseUint, parseAmount, parseToken, bytes. */
export class Refusal extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

/** `Alice`, ` alice.ai ` or `ALICE.AI` → `alice`: an Agent ID handle, 1 to 32 of a-z and 0-9, without `.ai`. */
export function parseHandle(input: unknown): string {
  const value = String(input ?? '').trim().toLowerCase()
  const handle = value.endsWith('.ai') ? value.slice(0, -3) : value
  if (!/^[a-z0-9]{1,32}$/.test(handle)) throw new Refusal('name must be an Agent ID name: 1 to 32 of a-z and 0-9, like alice or alice.ai', 400)
  return handle
}

/** `alice` → `alice.ai`. */
export const nameOf = (handle: string) => `${handle}.ai`

export function parseAddress(input: unknown, field: string): Address {
  const value = String(input ?? '').trim()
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

/** Runs a route: 503 before the contract is deployed, a Refusal as its own status, anything else as 502. */
export async function respond(run: (deps: Deps) => Promise<unknown>, deps = serverDeps()): Promise<Response> {
  try {
    if (!deps) return Response.json({ message: 'contract not deployed yet' }, { status: 503 })
    return Response.json(await run(deps))
  } catch (e) {
    if (e instanceof Refusal) return Response.json({ message: e.message }, { status: e.status })
    console.error(e)
    return Response.json({ message: 'BNB Chain is not answering right now, try again shortly' }, { status: 502 })
  }
}
