import { encodeFunctionData, formatUnits, zeroAddress, type Hex } from 'viem'

import { agentUri, emptyForm, formError, identityRegistryAbi, registrationFile } from '@/lib/register'

import { universeNamesAbi } from './abi'
import { CHAIN_ID, IDENTITY, TOKENS, type Deps } from './config'
import { bytes, NAME_SUFFIX, parseAddress, parseAmount, parseLabel, parseToken, parseUint, Refusal, refuseAi } from './input'
import { permit } from './permit'

/**
 * Exports calldata (GET /api/names/calldata logic) and ACTIONS. Answers `{ to, value, data, chainId, summary }` for
 * `baw contract-call preview`; `value` is wei as a decimal string. Params per action: claim `label, holder`;
 * setText `key, value`; linkAgent `agentId`; unlinkAgent and release none; pay `label, amount, memo?`;
 * payToken `token, label, amount, memo?`; registerAgent `holder, name, description, image?, url?` (to the ERC-8004
 * IdentityRegistry, not UniverseNames). `amount` is in whole BNB or tokens (`0.5`). Server only.
 */
export const ACTIONS = ['claim', 'setText', 'linkAgent', 'unlinkAgent', 'release', 'pay', 'payToken', 'registerAgent'] as const

export type Calldata = { to: string; value: string; data: Hex; chainId: typeof CHAIN_ID; summary: string }

/** The payee a payment names: it must exist and hold an Agent ID, else the contract would revert. */
async function payee(input: unknown, deps: Deps) {
  const label = parseLabel(input)
  const [holder, verified] = await deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'resolve', args: [label] })
  if (holder === zeroAddress) throw new Refusal(`${label}${NAME_SUFFIX} is not claimed on BNB Chain`, 404)
  if (!verified) throw new Refusal(`${label}${NAME_SUFFIX} no longer holds an Agent ID, so it cannot be paid`, 409)
  return { label, holder }
}

function memoOf(input: string | null): string {
  const memo = input ?? ''
  if (bytes(memo) > 256) throw new Refusal('memo must be at most 256 bytes', 400)
  return memo
}

export async function calldata(params: URLSearchParams, deps: Deps): Promise<Calldata> {
  refuseAi(params.values())
  const tx = (data: Hex, summary: string, value = 0n): Calldata => ({ to: deps.contract, value: value.toString(), data, chainId: CHAIN_ID, summary })
  const action = params.get('action')
  switch (action) {
    case 'claim': {
      const p = await permit({ label: params.get('label'), holder: params.get('holder') }, deps)
      const data = encodeFunctionData({ abi: universeNamesAbi, functionName: 'claim', args: [p.label, BigInt(p.deadline), p.signature] })
      return tx(data, `Claim ${p.label}${NAME_SUFFIX}. Send from ${p.holder} before ${new Date(p.deadline * 1000).toISOString()}.`)
    }
    case 'setText': {
      const key = params.get('key') ?? ''
      const value = params.get('value') ?? ''
      if (bytes(key) < 1 || bytes(key) > 64) throw new Refusal('key must be 1 to 64 bytes', 400)
      if (bytes(value) > 1024) throw new Refusal('value must be at most 1024 bytes', 400)
      return tx(encodeFunctionData({ abi: universeNamesAbi, functionName: 'setText', args: [key, value] }), `Set your text record "${key}" to "${value}".`)
    }
    case 'linkAgent': {
      const agentId = parseUint(params.get('agentId'), 'agentId')
      return tx(
        encodeFunctionData({ abi: universeNamesAbi, functionName: 'linkAgent', args: [agentId] }),
        `Link ERC-8004 agent #${agentId} (BNB Chain IdentityRegistry) to your name. The wallet must own the agent or be its agent wallet.`,
      )
    }
    case 'unlinkAgent':
      return tx(encodeFunctionData({ abi: universeNamesAbi, functionName: 'unlinkAgent' }), 'Unlink the ERC-8004 agent from your name.')
    case 'release':
      return tx(encodeFunctionData({ abi: universeNamesAbi, functionName: 'release' }), 'Release your universe name. Anyone may claim it after.')
    case 'pay': {
      const { label, holder } = await payee(params.get('label'), deps)
      const amount = parseAmount(params.get('amount'))
      const memo = memoOf(params.get('memo'))
      const data = encodeFunctionData({ abi: universeNamesAbi, functionName: 'pay', args: [label, memo] })
      return tx(data, `Pay ${formatUnits(amount, 18)} BNB to ${label}${NAME_SUFFIX} (${holder}).`, amount)
    }
    case 'payToken': {
      const token = parseToken(params.get('token'))
      const { label, holder } = await payee(params.get('label'), deps)
      const amount = parseAmount(params.get('amount'))
      const memo = memoOf(params.get('memo'))
      const shown = `${formatUnits(amount, 18)} ${TOKENS[token]}`
      const data = encodeFunctionData({ abi: universeNamesAbi, functionName: 'payToken', args: [token, label, amount, memo] })
      return tx(data, `Pay ${shown} to ${label}${NAME_SUFFIX} (${holder}). First approve exactly ${shown} (${token}) for ${deps.contract}.`)
    }
    case 'registerAgent': {
      const holder = parseAddress(params.get('holder'), 'holder')
      const form = { ...emptyForm, name: params.get('name') ?? '', description: params.get('description') ?? '', image: params.get('image') ?? '', website: params.get('url') ?? '' }
      const problem = formError(form)
      if (problem) throw new Refusal(problem, 400)
      if (bytes(form.description) > 1024) throw new Refusal('description must be at most 1024 bytes', 400)
      const label = await deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'labelOf', args: [holder] })
      const file = registrationFile(form)
      // No registrations entry: the agentId exists only after the mint.
      if (label) file.services.push({ name: 'ENS', endpoint: label + NAME_SUFFIX })
      const uri = agentUri(file)
      if (uri.length > 4096) throw new Refusal('the registration file is too big: keep name, description, image and url under 4096 bytes as a data URI', 400)
      const data = encodeFunctionData({ abi: identityRegistryAbi, functionName: 'register', args: [uri] })
      const named = label ? ` Its registration file names ${label}${NAME_SUFFIX}.` : ''
      return {
        ...tx(data, `Register ERC-8004 agent "${form.name.trim()}" in the BNB Chain IdentityRegistry, owned by the sending wallet; send from ${holder}.${named} Then read its agentId from /api/names/registered?tx=<hash> and link it with action=linkAgent.`),
        to: IDENTITY,
      }
    }
    default:
      throw new Refusal(`action must be one of ${ACTIONS.join(', ')}`, 400)
  }
}
