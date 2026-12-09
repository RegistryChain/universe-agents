import { mailFailure, mailJson, mailResponse, replyMail } from '@/lib/inboxStore'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const body = await mailJson(request, ['address', 'ts', 'sig', 'key', 'text'])
    return mailResponse(await replyMail((await context.params).id, body, body.key, body.text))
  } catch (error) { return mailFailure(error, 'The reply could not be completed. Try again later.') }
}
