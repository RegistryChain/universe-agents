import { keccak256, toBytes, zeroAddress, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

import { GRACE, subregistryAbi } from '@/lib/rent'

import { agentIdAbi, universeNamesAbi } from './abi'
import { AGENT_ID, CHAIN_ID, UNIVERSE_REGISTRY, type Deps } from './config'
import { NAME_SUFFIX, parseAddress, parseLabel, Refusal, refuseAi } from './input'

/** Exports permit (POST /api/names/permit logic), claimTypedData (the EIP-712 Claim the contract checks), PERMIT_TTL and the Permit type. Server only. */
export const PERMIT_TTL = 30 * 60

export const claimTypedData = (contract: Address, message: { holder: Address; label: string; deadline: bigint }) => ({
  domain: { name: 'UniverseNames', version: '1', chainId: CHAIN_ID, verifyingContract: contract },
  types: {
    Claim: [
      { name: 'holder', type: 'address' },
      { name: 'label', type: 'string' },
      { name: 'deadline', type: 'uint256' },
    ],
  },
  primaryType: 'Claim' as const,
  message,
})

export type Permit = { label: string; holder: Address; deadline: number; signature: Hex; contract: Address; chainId: typeof CHAIN_ID }

const OUTAGE = 'The universe.eth gateway is not answering, so reserved and Ethereum names cannot be checked; try again shortly'

/** GET on the universe.eth gateway; an outage refuses the permit (fail closed). */
async function gateway(deps: Deps, path: string, init: RequestInit): Promise<Response> {
  try {
    return await deps.fetch(`${deps.api}${path}`, { ...init, signal: AbortSignal.timeout(10_000) })
  } catch {
    throw new Refusal(OUTAGE, 503)
  }
}

/** Checks in SPEC order (`.ai` first so it gets its own message), then signs. Useless unless `holder` itself sends the claim. */
export async function permit(input: { label?: unknown; holder?: unknown }, deps: Deps): Promise<Permit> {
  if (!deps.signerKey) throw new Refusal('claims are not open yet: the claim signer is not set', 503)
  refuseAi([input.label, input.holder])
  const label = parseLabel(input.label)
  const holder = parseAddress(input.holder, 'holder')
  const name = label + NAME_SUFFIX

  const reserved = await gateway(deps, `/claim/reserved/${encodeURIComponent(label)}`, { next: { revalidate: 3600 } })
  if (!reserved.ok) throw new Refusal(OUTAGE, 503)
  const kind = (await reserved.json().catch(() => null)) as null | { reserved?: unknown; message?: unknown }
  if (!kind) throw new Refusal(OUTAGE, 503)
  if (kind.reserved) throw new Refusal(typeof kind.message === 'string' && kind.message ? kind.message : `${name} is reserved`, 409)

  const taken = await deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'holderOf', args: [keccak256(toBytes(label))] })
  if (taken !== zeroAddress) throw new Refusal(`${name} is already claimed on BNB Chain`, 409)

  const onEthereum = await gateway(deps, `/agents/${encodeURIComponent(name)}`, { cache: 'no-store' })
  if (onEthereum.status === 200) throw new Refusal(`${name} is already an agent's name on Ethereum`, 409)
  if (onEthereum.status !== 404) throw new Refusal(OUTAGE, 503)

  // Rented as a real ENSv2 name through UniverseRegistrar: taken while live and through its 28-day grace.
  const expiry = await deps.ethereum
    .readContract({ address: UNIVERSE_REGISTRY, abi: subregistryAbi, functionName: 'getExpiry', args: [BigInt(keccak256(toBytes(label)))] })
    .catch(() => {
      throw new Refusal('Ethereum is not answering, so names rented there cannot be checked; try again shortly', 503)
    })
  if (expiry !== 0n && BigInt(deps.now()) < expiry + BigInt(GRACE)) throw new Refusal(`${name} is already rented on Ethereum`, 409)

  const balance = await deps.client.readContract({ address: AGENT_ID, abi: agentIdAbi, functionName: 'balanceOf', args: [holder] })
  if (balance === 0n) throw new Refusal(`${holder} does not hold an Agent ID`, 403)
  // One name per wallet: without this the claim reverts on chain (AlreadyNamed) after the holder paid gas.
  const current = await deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'labelOf', args: [holder] })
  if (current) throw new Refusal(`${holder} already holds ${current}${NAME_SUFFIX}; release it first`, 409)

  const deadline = BigInt(deps.now() + PERMIT_TTL)
  const signature = await privateKeyToAccount(deps.signerKey).signTypedData(claimTypedData(deps.contract, { holder, label, deadline }))
  return { label, holder, deadline: Number(deadline), signature, contract: deps.contract, chainId: CHAIN_ID }
}
