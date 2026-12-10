import { createHmac } from 'node:crypto'
import { isAddress, zeroAddress } from 'viem'
import { client } from '@/lib/bsc/config'
import { callChallenge } from './challenge'
import { FindError, object } from './shared'
import { storageToken } from './store'
export type VerifiedCaller = { caller: string | null; quotaHash: string; address: string }
export async function verifyCaller(raw: unknown, id: string, tool: string, args: Record<string, unknown>): Promise<VerifiedCaller | null> {
  if (raw === undefined) return null
  const { address, ts, sig } = object(raw)
  if (typeof address !== 'string' || !isAddress(address) || address.toLowerCase() === zeroAddress || typeof ts !== 'number' || !Number.isSafeInteger(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > 300 || typeof sig !== 'string' || sig.length > 32_770 || !/^0x(?:[0-9a-fA-F]{2})+$/.test(sig)) throw new FindError('Sign a fresh call request with your wallet.', 400)
  let valid = false
  try { valid = await client.verifyMessage({ address, message: callChallenge(id, tool, address, ts, args), signature: sig as `0x${string}` }) }
  catch { throw new FindError('The wallet signature could not be verified.', 400) }
  if (!valid) throw new FindError('The wallet signature could not be verified.', 400)
  const lower = address.toLowerCase(), key = process.env.RECEIPT_HASH_KEY
  const digest = (secret: string) => createHmac('sha256', secret).update(lower).digest('hex').slice(0, 16)
  // The storage credential keeps wallet quotas stable without enabling proof when the receipt key is absent.
  return { address: lower, caller: key ? digest(key) : null, quotaHash: digest(key || storageToken()) }
}
