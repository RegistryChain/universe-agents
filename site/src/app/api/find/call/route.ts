import { answer, callBody, failure } from '@/lib/find/api'
import { call } from '@/lib/find/call'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30
export async function POST(request: Request) {
  try { const result = await call(await callBody(request), 'web', request.headers); return answer(result, 200, result.usage) } catch (error) { return failure(error) }
}
