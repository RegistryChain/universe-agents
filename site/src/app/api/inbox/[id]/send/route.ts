import { mailFailure, mailJson, mailResponse, sendMail } from '@/lib/inboxStore'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const body = await mailJson(request, ['address', 'ts', 'sig', 'to', 'subject', 'text'])
    return mailResponse(await sendMail((await context.params).id, body, body.to, body.subject, body.text))
  } catch (error) { return mailFailure(error, 'The email could not be completed. Try again later.') }
}
