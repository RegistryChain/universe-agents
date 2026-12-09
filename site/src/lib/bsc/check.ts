import { zeroAddress, type Address } from 'viem'

import { universeNamesAbi } from './abi'
import type { Deps } from './config'
import { nameOf, parseAddress, parseHandle, Refusal } from './input'
import { holdsKyc } from './kyc'
import { firstSeen, receipts, scanLogs } from './logs'

/** Exports check (GET /api/names/check logic: the trust check an agent runs before paying a wallet), verdictOf, and the CheckResult / Facts types. Server only. */
export type Facts = {
  holdsAgentId: boolean
  /** The wallet's Agent ID handle (without `.ai`), read live; null when none. */
  handle: string | null
  /** The holder claimed its page here: only then can it be paid by name. */
  claimed: boolean
  agentLinked: boolean
  agentId: string | null
  agentStillControlled: boolean
  checkedIn: boolean
  paymentsReceived: number
  distinctPayers: number
  distinctHolderPayers: number
  /** The wallet holds a Binance Account Bound token: a person who passed Binance's identity check stands behind it. */
  kyc: boolean
}

export type CheckResult = Facts & {
  query: string
  address: Address | null
  /** `<handle>.ai`, or null. */
  name: string | null
  verified: boolean
  /** Block number of the wallet's first logged interaction with the contract. */
  firstSeen: number | null
  verdict: 'verified' | 'unverified' | 'unknown'
  reasons: string[]
}

/** verified: holds an Agent ID, claimed its page, and still controls any linked agent. unknown: neither an Agent ID nor a claimed page. */
export function verdictOf(f: Facts): { verdict: CheckResult['verdict']; reasons: string[] } {
  const reasons = [
    f.holdsAgentId ? `holds an Agent ID${f.handle ? ` (${nameOf(f.handle)})` : ''}` : 'holds no Agent ID',
    f.claimed ? 'claimed its page here' : 'has not claimed its page here',
    f.agentLinked
      ? `linked to ERC-8004 agent #${f.agentId}, ${f.agentStillControlled ? 'still controlled by this wallet' : 'no longer controlled by this wallet'}`
      : 'no ERC-8004 agent linked',
    f.checkedIn ? 'checked in on chain' : 'never checked in',
    `received ${f.paymentsReceived} payments from ${f.distinctPayers} wallets (${f.distinctHolderPayers} holding an Agent ID)`,
    f.kyc ? 'holds a Binance KYC token (BAB): a checked person stands behind this wallet' : 'holds no Binance KYC token (BAB)',
  ]
  if (!f.holdsAgentId && !f.claimed) return { verdict: 'unknown', reasons }
  const verified = f.holdsAgentId && f.claimed && (!f.agentLinked || f.agentStillControlled)
  return { verdict: verified ? 'verified' : 'unverified', reasons }
}

/** By name (`alice` / `alice.ai`) or by 0x address. A name whose holder has not claimed its page answers `unknown` with no wallet. */
export async function check(params: { name?: string | null; address?: string | null }, deps: Deps): Promise<CheckResult> {
  let address: Address
  if (params.name) {
    const handle = parseHandle(params.name)
    const [holder] = await deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'resolve', args: [handle] })
    if (holder === zeroAddress) {
      return {
        query: params.name.trim(),
        address: null,
        handle: null,
        name: null,
        holdsAgentId: false,
        claimed: false,
        verified: false,
        agentLinked: false,
        agentId: null,
        agentStillControlled: false,
        checkedIn: false,
        paymentsReceived: 0,
        distinctPayers: 0,
        distinctHolderPayers: 0,
        kyc: false,
        firstSeen: null,
        verdict: 'unknown',
        reasons: [`${nameOf(handle)} has no claimed page here, so it cannot be checked or paid by name`],
      }
    }
    address = holder
  } else if (params.address) {
    address = parseAddress(params.address, 'address')
  } else {
    throw new Refusal('give ?name=<name.ai> or ?address=0x…', 400)
  }

  const [onChain, logs, kyc] = await Promise.all([
    deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'check', args: [address] }),
    scanLogs(deps),
    holdsKyc(address, deps.client),
  ])
  const [holdsAgentId, handle, claimed, agentLinked, agentId, agentStillControlled, checkedIn] = onChain
  const facts: Facts = {
    holdsAgentId,
    handle: handle || null,
    claimed,
    agentLinked,
    agentId: agentLinked ? agentId.toString() : null,
    agentStillControlled,
    checkedIn,
    ...receipts(logs, address),
    kyc,
  }
  return {
    query: (params.name || params.address || '').trim(),
    address,
    name: handle ? nameOf(handle) : null,
    verified: holdsAgentId && claimed,
    firstSeen: firstSeen(logs, address),
    ...facts,
    ...verdictOf(facts),
  }
}
