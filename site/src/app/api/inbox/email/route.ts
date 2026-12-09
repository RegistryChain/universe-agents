import { createHash } from 'node:crypto'
import { emailToMessage } from '@/lib/inbox'
import { boundedText, mailFailure, mailResponse, resolveRecipient, storeMessage, webhookSigned } from '@/lib/inboxStore'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET, apiKey = process.env.RESEND_API_KEY, token = process.env.BLOB_READ_WRITE_TOKEN
  if (!secret || !apiKey || !token) return mailResponse({ error: 'Email is not set up here.' }, 503)
  let body: string | null
  try { body = await boundedText(request.body, 65_536) } catch { body = null }
  if (body === null || !webhookSigned(secret, request.headers.get('svix-id') ?? '', request.headers.get('svix-timestamp') ?? '', request.headers.get('svix-signature') ?? '', body, Math.floor(Date.now() / 1000))) return mailResponse({ error: 'The webhook signature could not be verified.' }, 401)
  let event: { type?: unknown; data?: { email_id?: unknown; created_at?: unknown; to?: unknown } }
  try { event = JSON.parse(body) } catch { return mailResponse({ error: 'Send valid JSON.' }, 400) }
  const data = event?.data
  if (event?.type !== 'email.received' || !data) return mailResponse({ ok: true, stored: 0 })
  const emailId = typeof data.email_id === 'string' && data.email_id.length === 36 && /^[0-9a-f-]{36}$/i.test(data.email_id) ? data.email_id.toLowerCase() : null
  const at = typeof data.created_at === 'string' && data.created_at.length <= 40 && Number.isFinite(Date.parse(data.created_at)) ? new Date(data.created_at).toISOString() : null
  if (!emailId || !at) return mailResponse({ ok: true, stored: 0 })
  try {
    const recipients = new Map<string, string>()
    // Slice before resolving: at most three bounded chain reads, including unknown names.
    for (const address of (Array.isArray(data.to) ? data.to : []).slice(0, 3)) {
      const id = await resolveRecipient(address)
      if (id !== null && !recipients.has(id)) recipients.set(id, String(address).trim().toLowerCase())
    }
    if (!recipients.size) return mailResponse({ ok: true, stored: 0 })
    const response = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, { headers: { Authorization: `Bearer ${apiKey}` }, cache: 'no-store', signal: AbortSignal.timeout(8_000) })
    if (response.status === 404) return mailResponse({ ok: true, stored: 0 })
    if (!response.ok) return mailResponse({ error: 'The email could not be read. Try again later.' }, 503)
    const raw = await boundedText(response.body, 1_000_000)
    if (raw === null) return mailResponse({ error: 'The email is too large to read.' }, 503)
    const email = JSON.parse(raw) as { from?: unknown; subject?: unknown; text?: unknown; html?: unknown; message_id?: unknown; authentication?: { dmarc?: unknown } | null }
    if (!email || typeof email !== 'object' || Array.isArray(email)) throw new Error('Unreadable email')
    const name = createHash('sha256').update(emailId).digest('hex').slice(0, 8)
    let stored = 0
    for (const [id, to] of recipients) {
      const message = emailToMessage({ ...email, to, dmarc: email.authentication?.dmarc })
      const result = await storeMessage(id, message, token, at, name)
      if (result.status === 503) return mailResponse({ error: result.error }, 503)
      if (result.status === 200) stored++
    }
    return mailResponse({ ok: true, stored })
  } catch (error) { return mailFailure(error, 'The email could not be read or saved. Try again later.') }
}
