import { answer, failure, findQuery, rateLimit } from '@/lib/find/api'
import { logFind } from '@/lib/find/log'
import type { Usage } from '@/lib/find/types'
import { find } from '@/lib/find/find'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30
export async function GET(request: Request) {
  let usage: Usage | undefined
  try {
    usage = rateLimit(request.headers, 'find')
    const params = new URL(request.url).searchParams, query = findQuery(params), result = await find(query)
    logFind(query, result, 'web', params.get('browse') === 'auto')
    return answer(result, 200, usage)
  } catch (error) { return failure(error, usage) }
}
