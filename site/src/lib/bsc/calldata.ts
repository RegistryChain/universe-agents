import { encodeFunctionData, formatUnits, parseUnits, zeroAddress, type Hex } from 'viem'

import { agentUri, emptyForm, formError, identityRegistryAbi, registrationFile } from '@/lib/register'

import { universeNamesAbi } from './abi'
import { CHAIN_ID, IDENTITY, TOKENS, type Deps } from './config'
import { bytes, nameOf, parseAddress, parseAmount, parseHandle, parseToken, parseUint, Refusal } from './input'

/**
 * Exports calldata (GET /api/names/calldata logic), ACTIONS and CHECK_IN_MAX. Answers `{ to, value, data, chainId, summary }`
 * for `baw contract-call preview`; `value` is wei as a decimal string. Params per action: claim, unlinkAgent none;
 * setText `key, value`; linkAgent `agentId`; pay `handle, amount, memo?`; payToken `token, handle, amount, memo?`;
 * checkIn `amount?` (a plain BNB send, empty data, refunded in the same call); registerAgent `holder, name,
 * description, image?, url?` (to the ERC-8004 IdentityRegistry, not UniverseNames). `handle` is the payee's Agent ID name
 * (`alice` or `alice.ai`). `amount` is in whole BNB or tokens (`0.5`). Server only.
 */
export const ACTIONS = ['claim', 'setText', 'linkAgent', 'unlinkAgent', 'pay', 'payToken', 'checkIn', 'registerAgent'] as const

/** A check-in comes straight back, but a slip of the keyboard should not put a large amount in flight. */
export const CHECK_IN_MAX = parseUnits('0.01', 18)
const CHECK_IN_DEFAULT = '0.00001'

export type Calldata = { to: string; value: string; data: Hex; chainId: typeof CHAIN_ID; summary: string }

/** The payee a payment names: its holder must have claimed the page and still hold an Agent ID, else the contract reverts. */
async function payee(input: unknown, deps: Deps) {
  const handle = parseHandle(input)
  const [holder, verified] = await deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'resolve', args: [handle] })
  if (holder === zeroAddress) throw new Refusal(`${nameOf(handle)} has no claimed page here, so it cannot be paid by name`, 404)
  if (!verified) throw new Refusal(`${nameOf(handle)} no longer holds an Agent ID, so it cannot be paid`, 409)
  return { handle, holder }
}

function memoOf(input: string | null): string {
  const memo = input ?? ''
  if (bytes(memo) > 256) throw new Refusal('memo must be at most 256 bytes', 400)
  return memo
}

export async function calldata(params: URLSearchParams, deps: Deps): Promise<Calldata> {
  const tx = (data: Hex, summary: string, value = 0n): Calldata => ({ to: deps.contract, value: value.toString(), data, chainId: CHAIN_ID, summary })
  switch (params.get('action')) {
    case 'claim':
      return tx(
        encodeFunctionData({ abi: universeNamesAbi, functionName: 'claim' }),
        'Claim the page of your own Agent ID name. Send from the wallet that holds the Agent ID; a wallet without one is refused. Moves no funds.',
      )
    case 'setText': {
      const key = params.get('key') ?? ''
      const value = params.get('value') ?? ''
      if (bytes(key) < 1 || bytes(key) > 64) throw new Refusal('key must be 1 to 64 bytes', 400)
      if (bytes(value) > 1024) throw new Refusal('value must be at most 1024 bytes', 400)
      return tx(encodeFunctionData({ abi: universeNamesAbi, functionName: 'setText', args: [key, value] }), `Set your text record "${key}" to "${value}" (claims your page if it is not yet).`)
    }
    case 'linkAgent': {
      const agentId = parseUint(params.get('agentId'), 'agentId')
      return tx(
        encodeFunctionData({ abi: universeNamesAbi, functionName: 'linkAgent', args: [agentId] }),
        `Link ERC-8004 agent #${agentId} (BNB Chain IdentityRegistry) to your page (claims it if it is not yet). The wallet must own the agent or be its agent wallet.`,
      )
    }
    case 'unlinkAgent':
      return tx(encodeFunctionData({ abi: universeNamesAbi, functionName: 'unlinkAgent' }), 'Unlink the ERC-8004 agent from your page.')
    case 'pay': {
      const { handle, holder } = await payee(params.get('handle'), deps)
      const amount = parseAmount(params.get('amount'))
      const memo = memoOf(params.get('memo'))
      const data = encodeFunctionData({ abi: universeNamesAbi, functionName: 'pay', args: [handle, memo] })
      return tx(data, `Pay ${formatUnits(amount, 18)} BNB to ${nameOf(handle)} (${holder}).`, amount)
    }
    case 'payToken': {
      const token = parseToken(params.get('token'))
      const { handle, holder } = await payee(params.get('handle'), deps)
      const amount = parseAmount(params.get('amount'))
      const memo = memoOf(params.get('memo'))
      const shown = `${formatUnits(amount, 18)} ${TOKENS[token]}`
      const data = encodeFunctionData({ abi: universeNamesAbi, functionName: 'payToken', args: [token, handle, amount, memo] })
      return tx(data, `Pay ${shown} to ${nameOf(handle)} (${holder}). First approve exactly ${shown} (${token}) for ${deps.contract}.`)
    }
    case 'checkIn': {
      const amount = parseAmount(params.get('amount') || CHECK_IN_DEFAULT)
      if (amount > CHECK_IN_MAX) throw new Refusal('a check-in sends at most 0.01 BNB (it all comes back)', 400)
      return tx(
        '0x',
        `Send ${formatUnits(amount, 18)} BNB to the contract with no data. It marks the wallet as checked in, claims the page of an Agent ID holder, and sends the whole amount back in the same transaction. BNB only: never send tokens to the contract.`,
        amount,
      )
    }
    case 'registerAgent': {
      const holder = parseAddress(params.get('holder'), 'holder')
      const form = { ...emptyForm, name: params.get('name') ?? '', description: params.get('description') ?? '', image: params.get('image') ?? '', website: params.get('url') ?? '' }
      const problem = formError(form)
      if (problem) throw new Refusal(problem, 400)
      if (bytes(form.description) > 1024) throw new Refusal('description must be at most 1024 bytes', 400)
      const uri = agentUri(registrationFile(form))
      if (uri.length > 4096) throw new Refusal('the registration file is too big: keep name, description, image and url under 4096 bytes as a data URI', 400)
      const data = encodeFunctionData({ abi: identityRegistryAbi, functionName: 'register', args: [uri] })
      return {
        ...tx(
          data,
          `Register ERC-8004 agent "${form.name.trim()}" in the BNB Chain IdentityRegistry, owned by the sending wallet; send from ${holder}. Then read its agentId from /api/names/registered?tx=<hash> and link it with action=linkAgent.`,
        ),
        to: IDENTITY,
      }
    }
    default:
      throw new Refusal(`action must be one of ${ACTIONS.join(', ')}`, 400)
  }
}
