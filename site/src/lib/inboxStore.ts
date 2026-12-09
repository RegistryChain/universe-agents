import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { get, list, put } from '@vercel/blob'
import { BaseError, ContractFunctionRevertedError, isAddress, zeroAddress } from 'viem'
import { identityAbi, universeNamesAbi } from '@/lib/bsc/abi'
import { client, CONTRACT, IDENTITY } from '@/lib/bsc/config'
import { agentIdOk, blobPath, emailAgentId, freshEnough, messageKeyOk, overLimit, parseStored, STORED_LIMIT, type InboxMessage, type StoredInboxMessage, type MailMessage } from '@/lib/inbox'

// Bound the stream as well as the decoded text; Content-Length is not trusted.
export async function boundedText(stream: ReadableStream<Uint8Array> | null, limit: number): Promise<string | null> {
  if (!stream) return ''
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
      size += value.byteLength
      if (size > limit) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
}

export class MailError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}
export function mailResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
}
export function mailFailure(error: unknown, fallback: string, status = 503) {
  return mailResponse({ error: error instanceof MailError ? error.message : fallback }, error instanceof MailError ? error.status : status)
}

/** resolve reports a linked agent only while the claimed holder still controls it. No unclaimed wallet lookup. */
export async function resolveRecipient(address: unknown): Promise<string | null> {
  if (typeof address !== 'string' || address.length > 254) return null
  const id = emailAgentId(address)
  try {
    if (id !== null) {
      const owner = await client.readContract({ address: IDENTITY, abi: identityAbi, functionName: 'ownerOf', args: [BigInt(id)], blockTag: 'latest' })
      return owner === zeroAddress ? null : id
    }
    const match = /^([a-z0-9]{1,32})@openagent\.ing$/i.exec(address.trim())
    if (!match || !CONTRACT) return null
    const [holder, verified, linkedId, linked] = await client.readContract({ address: CONTRACT, abi: universeNamesAbi, functionName: 'resolve', args: [match[1].toLowerCase()], blockTag: 'latest' })
    return holder !== zeroAddress && verified && linked && agentIdOk(linkedId.toString()) ? linkedId.toString() : null
  } catch (error) {
    if (error instanceof BaseError && error.walk((cause) => cause instanceof ContractFunctionRevertedError) instanceof ContractFunctionRevertedError) return null
    throw new MailError('The agent could not be checked. Try again later.', 503)
  }
}

export async function authorizeMail(id: string, address: unknown, ts: unknown, sig: unknown, challenge: () => string): Promise<void> {
  if (!agentIdOk(id) || typeof address !== 'string' || address.length !== 42 || !isAddress(address) || address.toLowerCase() === zeroAddress || typeof ts !== 'number' || !freshEnough(ts, Math.floor(Date.now() / 1000)) || typeof sig !== 'string' || sig.length > 32_770 || !/^0x(?:[0-9a-fA-F]{2})+$/.test(sig) || /\s/.test(sig)) throw new MailError('Sign a fresh mailbox request with your wallet.', 401)
  const verified = await client.verifyMessage({ address, message: challenge(), signature: sig as `0x${string}` })
  if (!verified) throw new MailError('The wallet signature could not be verified.', 401)
  const [owner, agentWallet] = await Promise.all([
    client.readContract({ address: IDENTITY, abi: identityAbi, functionName: 'ownerOf', args: [BigInt(id)], blockTag: 'latest' }),
    client.readContract({ address: IDENTITY, abi: identityAbi, functionName: 'getAgentWallet', args: [BigInt(id)], blockTag: 'latest' }),
  ])
  if (owner === zeroAddress || ![owner.toLowerCase(), agentWallet.toLowerCase()].includes(address.toLowerCase())) throw new MailError('Use the wallet that owns this agent or its registered agent wallet.', 403)
}

export async function listStore(token: string, prefix = 'inbox/') {
  // A bounded complete listing is required for quotas; never send based on an incomplete count.
  const page = await list({ prefix, limit: 1_000, token })
  if (page.hasMore || page.blobs.length > 1_000) throw new MailError('The mailbox has reached its storage limit. Try again later.', 429)
  return page.blobs
}
export async function readStored(id: string, key: string, token: string): Promise<StoredInboxMessage | null> {
  if (!agentIdOk(id) || !messageKeyOk(key)) return null
  const result = await get(`inbox/${BigInt(id)}/${key}`, { access: 'private', token })
  if (!result) return null
  if (result.statusCode !== 200) throw new Error('Unreadable email')
  const text = await boundedText(result.stream, STORED_LIMIT)
  if (text === null) throw new Error('Unreadable email')
  const stored = parseStored(JSON.parse(text))
  if (stored && (key.endsWith('.out.json') !== (stored.dir === 'out'))) return null
  return stored
}
export function publicMessage(message: StoredInboxMessage, key: string): MailMessage {
  const { v, msgId, ...rest } = message
  void v; void msgId
  return { key, ...rest }
}
export async function putMessage(path: string, message: StoredInboxMessage, token: string) {
  await put(path, JSON.stringify(message), { access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json', token })
}

export type Stored = { status: 200 } | { status: 429 | 503; error: string }
/** The webhook already resolved existence in one bounded chain read per recipient. */
export async function storeMessage(id: string, message: InboxMessage, token: string, at = new Date(Date.now()).toISOString(), key = randomBytes(4).toString('hex')): Promise<Stored> {
  try {
    const path = blobPath(id, at, key)
    const store = await listStore(token)
    if (store.some((blob) => blob.pathname === path)) return { status: 200 }
    if (store.length >= 1_000) return { status: 429, error: 'The mailbox is full for now. Try again later.' }
    const messages = store.filter((blob) => blob.pathname.startsWith(`inbox/${id}/`))
    if (overLimit(messages.map((blob) => blob.uploadedAt.getTime()), Date.now())) return { status: 429, error: 'This mailbox has reached its message limit. Try again later.' }
    // Immutable deterministic paths also prevent concurrent webhook retries from creating duplicates.
    try { await putMessage(path, { v: 2, at, ...message, dir: 'in' }, token) }
    catch (error) {
      if (!(await listStore(token)).some((blob) => blob.pathname === path)) throw error
    }
    return { status: 200 }
  } catch (error) {
    return { status: error instanceof MailError && error.status === 429 ? 429 : 503, error: 'The email could not be saved. Try again later.' }
  }
}

/**
 * Svix signature, the scheme Resend signs webhooks with: HMAC-SHA256 over "id.timestamp.body", keyed with the base64
 * bytes after "whsec_". The header may carry several "v1,<base64>" entries; one match is enough. Times are Unix seconds.
 */
export function webhookSigned(secret: string, id: string, timestamp: string, signatures: string, body: string, now: number): boolean {
  if (!secret.startsWith('whsec_') || !id || id.length > 256 || signatures.length > 2_048 || timestamp.length > 12 || !/^[0-9]{1,12}$/.test(timestamp) || Math.abs(now - Number(timestamp)) > 300) return false
  const expected = createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${timestamp}.${body}`).digest()
  return signatures.split(' ').some((entry) => {
    const given = entry.startsWith('v1,') ? Buffer.from(entry.slice(3), 'base64') : null
    return !!given && given.length === expected.length && timingSafeEqual(given, expected)
  })
}
