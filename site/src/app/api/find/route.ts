import { answer, failure, findQuery, rateLimit } from '@/lib/find/api'
import { find } from '@/lib/find/find'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30
export async function GET(request: Request) {
  try { rateLimit(request.headers, 'find'); return answer(await find(findQuery(new URL(request.url).searchParams))) } catch (error) { return failure(error) }
}
