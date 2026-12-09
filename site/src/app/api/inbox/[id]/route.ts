import { agentIdOk, messageKeyOk, readChallenge, STORED_LIMIT, type MailMessage } from '@/lib/inbox'
import { authorizeMail, listStore, MailError, mailFailure, mailResponse, publicMessage, readStored } from '@/lib/inboxStore'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const token = process.env.BLOB_READ_WRITE_TOKEN
  if (!token) return mailResponse({ error: 'Email is not set up here.' }, 503)
  try {
    if (request.url.length > 36_000) throw new MailError('Sign a fresh mailbox request with your wallet.', 401)
    const { id: rawId } = await context.params
    const query = new URL(request.url).searchParams
    const address = query.get('address') ?? '', time = query.get('ts') ?? '', sig = query.get('sig') ?? ''
    if (!agentIdOk(time) || ['address', 'ts', 'sig'].some((key) => query.getAll(key).length !== 1)) throw new MailError('Sign a fresh mailbox request with your wallet.', 401)
    const folder = query.get('folder') ?? 'inbox'
    if (!['inbox', 'sent'].includes(folder) || query.getAll('folder').length > 1) throw new MailError('Use the Inbox or Sent folder.', 400)
    await authorizeMail(rawId, address, Number(time), sig, () => readChallenge(rawId, address, Number(time)))
    const id = BigInt(rawId).toString()
    const blobs = (await listStore(token, `inbox/${id}/`)).filter((blob) => {
      const key = blob.pathname.slice(`inbox/${id}/`.length)
      return blob.pathname.startsWith(`inbox/${id}/`) && messageKeyOk(key) && key.endsWith('.out.json') === (folder === 'sent')
    }).sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime()).slice(0, 50)
    const messages: MailMessage[] = []
    for (const blob of blobs) {
      if (blob.size > STORED_LIMIT) continue
      const key = blob.pathname.split('/').at(-1)!
      const stored = await readStored(id, key, token)
      if (stored) messages.push(publicMessage(stored, key))
    }
    return mailResponse({ messages: messages.sort((a, b) => b.at.localeCompare(a.at)) })
  } catch (error) { return mailFailure(error, 'The mailbox could not be read. Sign again and try later.', 403) }
}
function methodNotAllowed() {
  return Response.json({ error: 'Use GET to read email.' }, { status: 405, headers: { 'Cache-Control': 'no-store', Allow: 'GET' } })
}
export const POST = methodNotAllowed
export const PUT = methodNotAllowed
export const PATCH = methodNotAllowed
export const DELETE = methodNotAllowed
export const HEAD = methodNotAllowed
export const OPTIONS = methodNotAllowed
