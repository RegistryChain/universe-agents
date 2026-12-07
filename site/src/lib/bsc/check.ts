import { zeroAddress, type Address } from 'viem'

import { universeNamesAbi } from './abi'
import type { Deps } from './config'
import { NAME_SUFFIX, parseAddress, parseLabel, Refusal, refuseAi } from './input'
import { firstSeen, receipts, scanLogs } from './logs'

/** Exports check (GET /api/names/check logic: the trust check an agent runs before paying a wallet), verdictOf, and the CheckResult / Facts types. Server only. */
export type Facts = {
  holdsAgentId: boolean
  label: string | null
  agentLinked: boolean
  agentId: string | null
  agentStillControlled: boolean
  checkedIn: boolean
  paymentsReceived: number
  distinctPayers: number
  distinctHolderPayers: number
}

export type CheckResult = Facts & {
  query: string
  address: Address | null
  name: string | null
  verified: boolean
  /** Block number of the wallet's first logged interaction with the contract. */
  firstSeen: number | null
  verdict: 'verified' | 'unverified' | 'unknown'
  reasons: string[]
}

/** verified: holds an Agent ID, has a name, and still controls any linked agent. unknown: neither an Agent ID nor a name. */
export function verdictOf(f: Facts): { verdict: CheckResult['verdict']; reasons: string[] } {
  const reasons = [
    f.holdsAgentId ? 'holds an Agent ID' : 'holds no Agent ID',
    f.label ? `named ${f.label}${NAME_SUFFIX}` : 'has no universe name',
    f.agentLinked
      ? `linked to ERC-8004 agent #${f.agentId}, ${f.agentStillControlled ? 'still controlled by this wallet' : 'no longer controlled by this wallet'}`
      : 'no ERC-8004 agent linked',
    f.checkedIn ? 'checked in on chain' : 'never checked in',
    `received ${f.paymentsReceived} payments from ${f.distinctPayers} wallets (${f.distinctHolderPayers} holding an Agent ID)`,
  ]
  if (!f.holdsAgentId && !f.label) return { verdict: 'unknown', reasons }
  const verified = f.holdsAgentId && !!f.label && (!f.agentLinked || f.agentStillControlled)
  return { verdict: verified ? 'verified' : 'unverified', reasons }
}

export async function check(params: { name?: string | null; address?: string | null }, deps: Deps): Promise<CheckResult> {
  refuseAi([params.name, params.address])
  let address: Address
  if (params.name) {
    const label = parseLabel(params.name)
    const [holder] = await deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'resolve', args: [label] })
    if (holder === zeroAddress) {
      return {
        query: params.name.trim(),
        address: null,
        label: null,
        name: null,
        holdsAgentId: false,
        verified: false,
        agentLinked: false,
        agentId: null,
        agentStillControlled: false,
        checkedIn: false,
        paymentsReceived: 0,
        distinctPayers: 0,
        distinctHolderPayers: 0,
        firstSeen: null,
        verdict: 'unknown',
        reasons: [`${label}${NAME_SUFFIX} is not claimed on BNB Chain`],
      }
    }
    address = holder
  } else if (params.address) {
    address = parseAddress(params.address, 'address')
  } else {
    throw new Refusal('give ?name=<label> or ?address=0x…', 400)
  }

  const [onChain, logs] = await Promise.all([
    deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'check', args: [address] }),
    scanLogs(deps),
  ])
  const [holdsAgentId, label, agentLinked, agentId, agentStillControlled, checkedIn] = onChain
  const facts: Facts = {
    holdsAgentId,
    label: label || null,
    agentLinked,
    agentId: agentLinked ? agentId.toString() : null,
    agentStillControlled,
    checkedIn,
    ...receipts(logs, address),
  }
  return {
    query: (params.name || params.address || '').trim(),
    address,
    name: label ? label + NAME_SUFFIX : null,
    verified: holdsAgentId && !!label,
    firstSeen: firstSeen(logs, address),
    ...facts,
    ...verdictOf(facts),
  }
}
