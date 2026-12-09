import { createHash } from 'node:crypto'
import { emailAgentId, emailToMessage } from '@/lib/inbox'
import { boundedText, storeMessage, webhookSigned } from '@/lib/inboxStore'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const BODY_LIMIT = 65_536

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

/**
 * Resend calls this when an email arrives for <agent number>@openagent.ing. The email lands in that agent's inbox, where
 * only the owning wallet can read it. A 5xx answer asks Resend to try again; the stored path depends only on the email, so
 * a retry never stores it twice.
 */
export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET
  const key = process.env.RESEND_API_KEY
  const token = process.env.BLOB_READ_WRITE_TOKEN
  if (!secret || !key || !token) return reply({ error: 'Email is not set up here.' }, 503)
  let body: string | null
  try {
    body = await boundedText(request.body, BODY_LIMIT)
  } catch {
    body = null
  }
  const signed = body !== null && webhookSigned(secret, request.headers.get('svix-id') ?? '', request.headers.get('svix-timestamp') ?? '', request.headers.get('svix-signature') ?? '', body, Math.floor(Date.now() / 1000))
  if (!signed) return reply({ error: 'The webhook signature could not be verified.' }, 401)
  let event: { type?: unknown; data?: { email_id?: unknown; created_at?: unknown; to?: unknown } }
  try {
    event = JSON.parse(body!)
  } catch {
    return reply({ error: 'Send valid JSON.' }, 400)
  }
  const data = event?.data
  if (event?.type !== 'email.received' || !data) return reply({ ok: true, stored: 0 })
  const emailId = typeof data.email_id === 'string' && /^[0-9a-f-]{36}$/i.test(data.email_id) ? data.email_id : null
  const at = typeof data.created_at === 'string' && Number.isFinite(Date.parse(data.created_at)) ? new Date(data.created_at).toISOString() : null
  const ids = [...new Set((Array.isArray(data.to) ? data.to : []).map(emailAgentId).filter((id): id is string => id !== null))].slice(0, 3)
  if (!emailId || !at || ids.length === 0) return reply({ ok: true, stored: 0 })

  // The webhook carries no body: read the email from Resend, plain text only.
  let email: { from?: unknown; subject?: unknown; text?: unknown; authentication?: { dmarc?: unknown } | null }
  try {
    const response = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(8_000) })
    if (response.status === 404) return reply({ ok: true, stored: 0 })
    if (!response.ok) return reply({ error: 'The email could not be read. Try again later.' }, 503)
    email = await response.json()
  } catch {
    return reply({ error: 'The email could not be read. Try again later.' }, 503)
  }
  const message = emailToMessage({ from: email.from, subject: email.subject, text: email.text, dmarc: email.authentication?.dmarc })
  if ('error' in message) return reply({ ok: true, stored: 0 })
  const name = createHash('sha256').update(emailId).digest('hex').slice(0, 8)
  let stored = 0
  for (const id of ids) {
    const result = await storeMessage(id, message, token, at, name)
    if (result.status === 503) return reply({ error: result.error }, 503)
    if (result.status === 200) stored++
  }
  return reply({ ok: true, stored })
}
