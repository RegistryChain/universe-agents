import { answer, callBody, failure, rateLimit } from '@/lib/find/api'
import { call } from '@/lib/find/call'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30
export async function POST(request: Request) {
  try { rateLimit(request.headers, 'call'); return answer(await call(await callBody(request), 'web')) } catch (error) { return failure(error) }
}
