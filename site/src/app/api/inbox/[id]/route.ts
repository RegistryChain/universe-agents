import { agentIdOk } from '@/lib/inbox'
import { deleteMail, listMail, readMail, waitForOtp, MailError, mailFailure, mailJson, mailResponse } from '@/lib/inboxStore'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  try {
    if (request.url.length > 36_000) throw new MailError('Sign a fresh mailbox request with your wallet.', 401)
    const { id } = await context.params
    const query = new URL(request.url).searchParams
    const address = query.get('address') ?? '', time = query.get('ts') ?? '', sig = query.get('sig') ?? ''
    if (!agentIdOk(time) || ['address', 'ts', 'sig'].some((key) => query.getAll(key).length !== 1)) throw new MailError('Sign a fresh mailbox request with your wallet.', 401)
    if (['folder', 'key', 'since', 'wait'].some((key) => query.getAll(key).length > 1)) throw new MailError('Use each mailbox query field once.', 400)
    const auth = { address, ts: Number(time), sig }
    if (query.has('key')) return mailResponse(await readMail(id, auth, query.get('key')))
    if (query.has('wait')) {
      if (query.get('wait') !== 'otp' || !agentIdOk(query.get('since'))) throw new MailError('Use wait=otp and since in Unix seconds.', 400)
      return mailResponse(await waitForOtp(id, auth, Number(query.get('since'))))
    }
    return mailResponse(await listMail(id, auth, query.get('folder') ?? 'inbox'))
  } catch (error) { return mailFailure(error, 'The mailbox could not be read. Sign again and try later.') }
}
export async function DELETE(request: Request, context: Context) {
  try {
    const body = await mailJson(request, ['address', 'ts', 'sig', 'key'])
    return mailResponse(await deleteMail((await context.params).id, body, body.key))
  } catch (error) { return mailFailure(error, 'The email could not be deleted. Try again later.') }
}
function methodNotAllowed() {
  return Response.json({ error: 'Use GET to read email or DELETE to delete it.' }, { status: 405, headers: { 'Cache-Control': 'no-store', Allow: 'GET, DELETE' } })
}
export const POST = methodNotAllowed
export const PUT = methodNotAllowed
export const PATCH = methodNotAllowed
export const HEAD = methodNotAllowed
export const OPTIONS = methodNotAllowed
