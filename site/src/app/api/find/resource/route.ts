import { answer, failure, rateLimit } from '@/lib/find/api'
import { inspect } from '@/lib/find/find'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30
export async function GET(request: Request) {
  try { rateLimit(request.headers, 'find'); return answer(await inspect(new URL(request.url).searchParams.get('id'))) } catch (error) { return failure(error) }
}
