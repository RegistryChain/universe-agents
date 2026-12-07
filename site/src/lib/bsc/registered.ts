import { isAddressEqual, parseEventLogs, TransactionReceiptNotFoundError, type Hex, type PublicClient } from 'viem'

import { identityRegistryAbi } from '@/lib/register'

import { IDENTITY } from './config'
import { Refusal } from './input'

/**
 * GET /api/names/registered?tx=<hash> logic: the ERC-8004 agent a `register` transaction minted on BNB Chain, read from
 * the receipt's IdentityRegistry `Registered` event, as `{ agentId, owner }` (agentId a decimal string) for calldata
 * action=linkAgent. 404 when the receipt is missing or carries no such event. Server only.
 */
export async function registered(params: URLSearchParams, client: Pick<PublicClient, 'getTransactionReceipt'>) {
  const hash = params.get('tx')?.trim() ?? ''
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Refusal('tx must be a transaction hash: 0x and 64 hex digits', 400)
  const receipt = await client.getTransactionReceipt({ hash: hash as Hex }).catch((e: unknown) => {
    if (e instanceof TransactionReceiptNotFoundError) throw new Refusal('no such transaction on BNB Chain yet: wait until it is confirmed', 404)
    throw e
  })
  const event = parseEventLogs({ abi: identityRegistryAbi, eventName: 'Registered', logs: receipt.logs }).find((l) => isAddressEqual(l.address, IDENTITY))
  if (!event) throw new Refusal('that transaction registered no ERC-8004 agent on BNB Chain', 404)
  return { agentId: event.args.agentId.toString(), owner: event.args.owner }
}
