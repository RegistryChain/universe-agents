import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { list, put } from '@vercel/blob'
import { BaseError, ContractFunctionRevertedError, zeroAddress } from 'viem'
import { identityAbi } from '@/lib/bsc/abi'
import { client, IDENTITY } from '@/lib/bsc/config'
import { blobPath, overLimit, type InboxMessage } from '@/lib/inbox'

/** Server only: what the page form and the email webhook share. */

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

export type Stored = { status: 200 } | { status: 404 | 429 | 503; error: string }

/**
 * The agent must exist and the caps must hold; then the message is stored privately. `id` is a canonical agent number.
 * A caller that may deliver the same message twice (a webhook retry) passes its own `at` and `key`: the same pair is stored once.
 */
export async function storeMessage(id: string, message: InboxMessage, token: string, at = new Date(Date.now()).toISOString(), key = randomBytes(4).toString('hex')): Promise<Stored> {
  try {
    const owner = await client.readContract({ address: IDENTITY, abi: identityAbi, functionName: 'ownerOf', args: [BigInt(id)], blockTag: 'latest' })
    if (owner === zeroAddress) return { status: 404, error: 'That agent was not found.' }
  } catch (error) {
    if (error instanceof BaseError && error.walk((cause) => cause instanceof ContractFunctionRevertedError) instanceof ContractFunctionRevertedError) {
      return { status: 404, error: 'That agent was not found.' }
    }
    return { status: 503, error: 'The agent could not be checked. Try again later.' }
  }
  try {
    const path = blobPath(id, at, key)
    // shortcut: one store-wide cap of 1,000 messages bounds storage cost while there is no per-sender limit, use a real quota before use beyond the hackathon.
    const store = await list({ prefix: 'inbox/', limit: 1_000, token })
    if (store.blobs.some((blob) => blob.pathname === path)) return { status: 200 }
    if (store.hasMore || store.blobs.length >= 1_000) return { status: 429, error: 'The inbox is full for now. Try again later.' }
    const messages = store.blobs.filter((blob) => blob.pathname.startsWith(`inbox/${id}/`))
    if (overLimit(messages.map((blob) => blob.uploadedAt.getTime()), Date.now())) {
      return { status: 429, error: 'This inbox has reached its message limit. Try again later.' }
    }
    // shortcut: Blob list then put is not atomic across requests, use an atomic quota before use beyond the hackathon.
    await put(path, JSON.stringify({ v: 1, at, ...message }), {
      access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json', token,
    })
    return { status: 200 }
  } catch {
    return { status: 503, error: 'The message could not be saved. Try again later.' }
  }
}

/**
 * Svix signature, the scheme Resend signs webhooks with: HMAC-SHA256 over "id.timestamp.body", keyed with the base64
 * bytes after "whsec_". The header may carry several "v1,<base64>" entries; one match is enough. Times are Unix seconds.
 */
export function webhookSigned(secret: string, id: string, timestamp: string, signatures: string, body: string, now: number): boolean {
  if (!secret.startsWith('whsec_') || !id || !/^[0-9]{1,12}$/.test(timestamp) || Math.abs(now - Number(timestamp)) > 300) return false
  const expected = createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${timestamp}.${body}`).digest()
  return signatures.split(' ').some((entry) => {
    const given = entry.startsWith('v1,') ? Buffer.from(entry.slice(3), 'base64') : null
    return !!given && given.length === expected.length && timingSafeEqual(given, expected)
  })
}
