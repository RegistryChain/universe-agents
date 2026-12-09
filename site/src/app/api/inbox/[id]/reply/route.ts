import { createHash } from 'node:crypto'
import { blobPath, cleanText, emailToMessage, mailAddress, messageKeyOk, replyChallenge, type StoredInboxMessage } from '@/lib/inbox'
import { authorizeMail, boundedText, listStore, MailError, mailFailure, mailResponse, publicMessage, putMessage, readStored } from '@/lib/inboxStore'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Serialize replies within an instance. Blob list/put cannot enforce atomic quotas across instances.
let pending: Promise<void> = Promise.resolve()
async function serial<T>(run: () => Promise<T>): Promise<T> {
  const previous = pending
  let release!: () => void
  pending = new Promise<void>((resolve) => { release = resolve })
  await previous
  try { return await run() } finally { release() }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const token = process.env.BLOB_READ_WRITE_TOKEN, apiKey = process.env.RESEND_API_KEY
  if (!token || !apiKey) return mailResponse({ error: 'Email is not set up here.' }, 503)
  try {
    const raw = await boundedText(request.body, 16_384)
    if (raw === null) throw new MailError('Keep the whole reply request under 16 KB.', 413)
    let body: { address?: unknown; ts?: unknown; sig?: unknown; key?: unknown; text?: unknown }
    try { body = JSON.parse(raw) } catch { throw new MailError('Send the reply as valid JSON.', 400) }
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !['address', 'ts', 'sig', 'key', 'text'].includes(key))) throw new MailError('Use only the address, ts, sig, key and text fields.', 400)
    const { id: rawId } = await context.params
    const { address, ts, sig, key, text } = body
    if (!messageKeyOk(key) || key.endsWith('.out.json')) throw new MailError('Choose an email in this agent’s Inbox to reply to.', 400)
    if (typeof text !== 'string' || text.length < 1 || text.length > 5_000 || !cleanText(text, 5_000, true)) throw new MailError('Write a reply between 1 and 5,000 characters.', 400)
    await authorizeMail(rawId, address, ts, sig, () => replyChallenge(rawId, address as string, ts as number, key, text))
    const id = BigInt(rawId).toString()
    return await serial(async () => {
      const original = await readStored(id, key, token)
      if (!original) throw new MailError('That email was not found in this agent’s Inbox.', 404)
      if (original.dir !== 'in' || original.dmarc !== 'pass' || !mailAddress(original.from.address)) throw new MailError('You cannot reply: this sender’s address is not verified.', 403)
      const challenge = replyChallenge(rawId, address as string, ts as number, key, text)
      const digest = createHash('sha256').update(challenge).digest('hex')
      const at = new Date((ts as number) * 1000).toISOString()
      const path = blobPath(id, at, digest.slice(0, 8), 'out')
      const store = await listStore(token)
      if (store.some((blob) => blob.pathname === path)) return mailResponse({ ok: true })
      const sent = store.filter((blob) => /^inbox\/[0-9]{1,12}\//.test(blob.pathname) && messageKeyOk(blob.pathname.split('/').at(-1)) && blob.pathname.endsWith('.out.json'))
      if (sent.some((blob) => !Number.isFinite(blob.uploadedAt.getTime()))) throw new Error('Unreadable mail quota')
      const recent = sent.filter((blob) => blob.uploadedAt.getTime() >= Date.now() - 86_400_000)
      if (recent.filter((blob) => blob.pathname.startsWith(`inbox/${id}/`)).length >= 5) throw new MailError('This agent has reached its limit of 5 replies a day. Try again later.', 429)
      if (recent.length >= 50) throw new MailError('Open Agent has reached its limit of 50 replies a day. Try again later.', 429)
      if (store.length >= 1_000) throw new MailError('The mailbox is full for now. Try again later.', 429)
      const subject = `Re: ${original.subject.replace(/^(?:\s*re:\s*)+/i, '')}`.slice(0, 300)
      const outgoing = `${cleanText(text, 5_000, true)}\n\nSent by agent #${id} through Open Agent · https://openagent.ing/agent/${id}`
      let response: Response
      try {
        response = await fetch('https://api.resend.com/emails', {
          method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `mail-${digest}` },
          body: JSON.stringify({ from: `Agent #${id} <${id}@openagent.ing>`, to: [original.from.address], subject, text: outgoing, ...(original.msgId ? { headers: { 'In-Reply-To': original.msgId, References: original.msgId } } : {}) }),
          signal: AbortSignal.timeout(8_000),
        })
      } catch { throw new MailError('The reply could not be sent. Try again later.', 502) }
      if (!response.ok) throw new MailError('The reply could not be sent. Try again later.', 502)
      const message: StoredInboxMessage = { ...emailToMessage({ from: `Agent #${id} <${id}@openagent.ing>`, to: original.from.address, subject, text: outgoing }), v: 2, at, dir: 'out', otp: null }
      try { await putMessage(path, message, token) }
      catch { throw new MailError('The reply was sent, but its Sent copy could not be saved. Retry the same signed request to save it.', 503) }
      return mailResponse({ ok: true, message: publicMessage(message, path.split('/').at(-1)!) })
    })
  } catch (error) { return mailFailure(error, 'The reply could not be completed. Try again later.') }
}
