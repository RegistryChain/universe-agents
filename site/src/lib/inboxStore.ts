import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { del, get, list, put } from '@vercel/blob'
import { BaseError, ContractFunctionRevertedError, isAddress, zeroAddress } from 'viem'
import { kycHolders } from '@/lib/bsc/kyc'
import { identityAbi, universeNamesAbi } from '@/lib/bsc/abi'
import { client, CONTRACT, IDENTITY } from '@/lib/bsc/config'
import { agentIdOk, blobPath, cleanText, emailToMessage, mailAddress, readChallenge, replyChallenge, sendChallenge, deleteChallenge, emailAgentId, freshEnough, messageKeyOk, overLimit, parseStored, STORED_LIMIT, type InboxMessage, type StoredInboxMessage, type MailMessage } from '@/lib/inbox'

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

export async function authorizeMail(id: string, address: unknown, ts: unknown, sig: unknown, challenge: () => string): Promise<string[]> {
  if (!agentIdOk(id) || typeof address !== 'string' || address.length !== 42 || !isAddress(address) || address.toLowerCase() === zeroAddress || typeof ts !== 'number' || !freshEnough(ts, Math.floor(Date.now() / 1000)) || typeof sig !== 'string' || sig.length > 32_770 || !/^0x(?:[0-9a-fA-F]{2})+$/.test(sig) || /\s/.test(sig)) throw new MailError('Sign a fresh mailbox request with your wallet.', 401)
  const verified = await client.verifyMessage({ address, message: challenge(), signature: sig as `0x${string}` })
  if (!verified) throw new MailError('The wallet signature could not be verified.', 401)
  const [owner, agentWallet] = await Promise.all([
    client.readContract({ address: IDENTITY, abi: identityAbi, functionName: 'ownerOf', args: [BigInt(id)], blockTag: 'latest' }),
    client.readContract({ address: IDENTITY, abi: identityAbi, functionName: 'getAgentWallet', args: [BigInt(id)], blockTag: 'latest' }),
  ])
  if (owner === zeroAddress || ![owner.toLowerCase(), agentWallet.toLowerCase()].includes(address.toLowerCase())) throw new MailError('Use the wallet that owns this agent or its registered agent wallet.', 403)
  return [owner, agentWallet].filter((wallet) => wallet !== zeroAddress)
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
export function publicMessage(message: StoredInboxMessage, key: string, includeHtml = false): MailMessage {
  const { v, msgId, html, ...rest } = message
  void v; void msgId
  return { key, ...rest, hasHtml: !!html, ...(includeHtml && html ? { html } : {}) }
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

export type MailAuth = { address?: unknown; ts?: unknown; sig?: unknown }
function storageToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN
  if (!token) throw new MailError('Email is not set up here.', 503)
  return token
}
async function authorizeRead(id: string, auth: MailAuth) {
  await authorizeMail(id, auth.address, auth.ts, auth.sig, () => readChallenge(id, auth.address as string, auth.ts as number))
}
async function folderMessages(id: string, folder: 'inbox' | 'sent', token: string) {
  const prefix = `inbox/${BigInt(id)}/`
  const blobs = (await listStore(token, prefix)).filter((blob) => {
    const key = blob.pathname.slice(prefix.length)
    return blob.pathname.startsWith(prefix) && messageKeyOk(key) && key.endsWith('.out.json') === (folder === 'sent')
  }).sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())
  const messages: MailMessage[] = []
  for (const blob of blobs.slice(0, 50)) {
    if (blob.size > STORED_LIMIT) continue
    const key = blob.pathname.slice(prefix.length)
    const stored = await readStored(id, key, token)
    if (stored) messages.push(publicMessage(stored, key))
  }
  return { messages: messages.sort((a, b) => b.at.localeCompare(a.at)), count: blobs.length }
}
export async function listMail(id: string, auth: MailAuth, folder: unknown = 'inbox') {
  if (folder !== 'inbox' && folder !== 'sent') throw new MailError('Use the Inbox or Sent folder.', 400)
  await authorizeRead(id, auth)
  return { ...await folderMessages(id, folder, storageToken()), composeEnabled: process.env.MAIL_COMPOSE !== 'off' }
}
export async function readMail(id: string, auth: MailAuth, key: unknown) {
  if (!messageKeyOk(key)) throw new MailError('Use a valid message key.', 400)
  await authorizeRead(id, auth)
  const message = await readStored(id, key, storageToken())
  if (!message) throw new MailError('That email was not found in this agent’s mailbox.', 404)
  return { message: publicMessage(message, key, true) }
}
export async function deleteMail(id: string, auth: MailAuth, key: unknown) {
  if (!messageKeyOk(key)) throw new MailError('Use a valid message key.', 400)
  await authorizeMail(id, auth.address, auth.ts, auth.sig, () => deleteChallenge(id, auth.address as string, auth.ts as number, key))
  const token = storageToken()
  const message = await readStored(id, key, token)
  if (!message) throw new MailError('That email was not found in this agent’s mailbox.', 404)
  return serial(async () => {
    const path = `inbox/${BigInt(id)}/${key}`
    if (message.dir === 'out') {
      // Keep only a quota receipt: deleting mail must not reset sending caps or idempotency.
      const receipt = `inbox/${BigInt(id)}/deleted/${key}`
      const store = await listStore(token)
      if (!store.some((blob) => blob.pathname === receipt)) {
        try { await put(receipt, '{}', { access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json', token }) }
        catch (error) { if (!(await listStore(token)).some((blob) => blob.pathname === receipt)) throw error }
      }
    }
    await del(path, { token })
    return { ok: true }
  })
}
export async function waitForOtp(id: string, auth: MailAuth, since: unknown) {
  if (typeof since !== 'number' || !Number.isSafeInteger(since) || since < 0 || since > 253402300799) throw new MailError('Use Unix seconds for the earliest email time.', 400)
  await authorizeRead(id, auth)
  const token = storageToken(), deadline = Date.now() + 25_000
  for (;;) {
    const { messages } = await folderMessages(id, 'inbox', token)
    const message = messages.find((m) => Date.parse(m.at) > since * 1000 && m.otp)
    if (message) return { found: true, key: message.key, otp: message.otp, at: message.at }
    if (Date.now() + 3_000 > deadline) return { found: false }
    await new Promise((resolve) => setTimeout(resolve, 3_000))
  }
}

// shortcut: Blob cannot enforce atomic quotas across instances; use an atomic store before scaling mail traffic.
let pending: Promise<void> = Promise.resolve()
async function serial<T>(run: () => Promise<T>): Promise<T> {
  const previous = pending
  let release!: () => void
  pending = new Promise<void>((resolve) => { release = resolve })
  await previous
  try { return await run() } finally { release() }
}
const KYC_REQUIRED = 'Sending a new email needs a Binance KYC token on the wallet that owns the agent or on its registered agent wallet. Replies to verified senders work without it.'
async function requireComposeKyc(wallets: string[]) {
  try {
    // kycHolders normally tolerates failed calls; sending must distinguish failure from a checked denial.
    const holders = await kycHolders(wallets, {
      multicall: async (args) => {
        const results = await client.multicall(args)
        if (results.length !== args.contracts.length || results.some((r) => !r || typeof r !== 'object' || !('status' in r) || r.status !== 'success')) throw new Error('KYC read failed')
        return results
      },
    })
    if (!holders.size) throw new MailError(KYC_REQUIRED, 403)
  } catch (error) {
    if (error instanceof MailError) throw error
    throw new MailError('Binance KYC could not be checked. Try again later.', 503)
  }
}
export async function replyMail(rawId: string, auth: MailAuth, key: unknown, text: unknown) {
  if (!messageKeyOk(key) || key.endsWith('.out.json')) throw new MailError('Choose an email in this agent’s Inbox to reply to.', 400)
  if (typeof text !== 'string' || text.length < 1 || text.length > 5_000 || !cleanText(text, 5_000, true)) throw new MailError('Write a reply between 1 and 5,000 characters.', 400)
  await authorizeMail(rawId, auth.address, auth.ts, auth.sig, () => replyChallenge(rawId, auth.address as string, auth.ts as number, key, text))
  const token = storageToken(), id = BigInt(rawId).toString()
  const original = await readStored(id, key, token)
  if (!original) throw new MailError('That email was not found in this agent’s Inbox.', 404)
  if (original.dir !== 'in' || original.dmarc !== 'pass' || !mailAddress(original.from.address)) throw new MailError('You cannot reply: this sender’s address is not verified.', 403)
  return sendOutgoing(id, auth.ts as number, replyChallenge(rawId, auth.address as string, auth.ts as number, key, text), {
    to: original.from.address, subject: `Re: ${original.subject.replace(/^(?:\s*re:\s*)+/i, '')}`.slice(0, 300), text, msgId: original.msgId, kind: 'reply',
  }, token)
}
export async function sendMail(rawId: string, auth: MailAuth, to: unknown, subject: unknown, text: unknown) {
  if (process.env.MAIL_COMPOSE === 'off') throw new MailError('Sending new email is turned off here.', 503)
  if (typeof to !== 'string' || !mailAddress(to) || to.toLowerCase().endsWith('@openagent.ing') || typeof subject !== 'string' || subject.length < 1 || subject.length > 200 || !cleanText(subject, 200) || typeof text !== 'string' || text.length < 1 || text.length > 5_000 || !cleanText(text, 5_000, true)) throw new MailError('Use one outside email address, a subject of 1 to 200 characters and text of 1 to 5,000 characters.', 400)
  const wallets = await authorizeMail(rawId, auth.address, auth.ts, auth.sig, () => sendChallenge(rawId, auth.address as string, auth.ts as number, to, subject, text))
  await requireComposeKyc(wallets)
  return sendOutgoing(BigInt(rawId).toString(), auth.ts as number, sendChallenge(rawId, auth.address as string, auth.ts as number, to, subject, text), { to: to.toLowerCase(), subject: cleanText(subject, 200), text, kind: 'new' }, storageToken())
}
async function sendOutgoing(id: string, ts: number, challenge: string, mail: { to: string; subject: string; text: string; msgId?: string; kind: 'new' | 'reply' }, token: string) {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) throw new MailError('Email is not set up here.', 503)
  return serial(async () => {
    const digest = createHash('sha256').update(challenge).digest('hex')
    const at = new Date(ts * 1000).toISOString()
    const path = blobPath(id, at, digest.slice(0, 8), mail.kind === 'new' ? 'new' : 'out')
    const store = await listStore(token)
    const quotaPath = (path: string) => path.replace(/^(inbox\/[0-9]{1,12}\/)deleted\//, '$1')
    if (store.some((blob) => quotaPath(blob.pathname) === path)) return { ok: true }
    const sent = [...new Map(store.map((blob) => [quotaPath(blob.pathname), { ...blob, pathname: quotaPath(blob.pathname) }])).values()].filter((blob) => /^inbox\/[0-9]{1,12}\//.test(blob.pathname) && messageKeyOk(blob.pathname.split('/').at(-1)) && blob.pathname.endsWith('.out.json') && blob.pathname.endsWith('.new.out.json') === (mail.kind === 'new'))
    if (sent.some((blob) => !Number.isFinite(blob.uploadedAt.getTime()))) throw new Error('Unreadable mail quota')
    const recent = sent.filter((blob) => blob.uploadedAt.getTime() >= Date.now() - 86_400_000)
    const agentCap = mail.kind === 'new' ? 3 : 5, siteCap = mail.kind === 'new' ? 20 : 50, noun = mail.kind === 'new' ? 'new emails' : 'replies'
    if (recent.filter((blob) => blob.pathname.startsWith(`inbox/${id}/`)).length >= agentCap) throw new MailError(`This agent has reached its limit of ${agentCap} ${noun} a day. Try again later.`, 429)
    if (recent.length >= siteCap) throw new MailError(`Open Agent has reached its limit of ${siteCap} ${noun} a day. Try again later.`, 429)
    if (store.length >= 1_000) throw new MailError('The mailbox is full for now. Try again later.', 429)
    const outgoing = `${cleanText(mail.text, 5_000, true)}\n\nSent by agent #${id} through Open Agent · https://openagent.ing/agent/${id}`
    let response: Response
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `mail-${digest}` },
        body: JSON.stringify({ from: `Agent #${id} <${id}@openagent.ing>`, to: [mail.to], subject: mail.subject, text: outgoing, ...(mail.msgId ? { headers: { 'In-Reply-To': mail.msgId, References: mail.msgId } } : {}) }),
        signal: AbortSignal.timeout(8_000),
      })
    } catch { throw new MailError('The email could not be sent. Try again later.', 502) }
    if (!response.ok) throw new MailError('The email could not be sent. Try again later.', 502)
    const message: StoredInboxMessage = { ...emailToMessage({ from: `Agent #${id} <${id}@openagent.ing>`, to: mail.to, subject: mail.subject, text: outgoing }), v: 2, at, dir: 'out', otp: null }
    try { await putMessage(path, message, token) }
    catch { throw new MailError('The email was sent, but its Sent copy could not be saved. Retry the same signed request to save it.', 503) }
    return { ok: true, message: publicMessage(message, path.split('/').at(-1)!) }
  })
}
export async function mailJson(request: Request, fields: string[]) {
  const raw = await boundedText(request.body, 16_384)
  if (raw === null) throw new MailError('Keep the whole email request under 16 KB.', 413)
  let body: Record<string, unknown>
  try { body = JSON.parse(raw) } catch { throw new MailError('Send the email request as valid JSON.', 400) }
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !fields.includes(key))) throw new MailError(`Use only the ${fields.join(', ')} fields.`, 400)
  return body
}
