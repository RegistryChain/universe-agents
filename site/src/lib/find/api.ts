import { boundedText } from './safeFetch'
import { FindError, object } from './shared'
import { FIND_PER_MINUTE, PLANS } from './pricing'
import type { Usage, FindRequest } from './types'
export function answer(body: unknown, status = 200, usage?: Usage) { return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...(usage ? { 'RateLimit-Limit': String(usage.limit), 'RateLimit-Remaining': String(usage.remaining), 'RateLimit-Reset': String(usage.reset) } : {}) } }) }
export function failure(error: unknown, usage?: Usage) { return answer({ error: error instanceof FindError ? error.message : 'The request could not be completed. Try again later.' }, error instanceof FindError ? error.status : 503, error instanceof FindError ? error.usage ?? usage : usage) }
export function parseFind(input: Record<string, unknown>): FindRequest {
  if (typeof input.task !== 'string' || input.task.length > 200) throw new FindError('Use a task of at most 200 characters.', 400)
  if (input.protocol !== undefined && input.protocol !== 'mcp' && input.protocol !== 'a2a') throw new FindError('Choose MCP or A2A.', 400)
  for (const flag of ['live', 'free', 'kyc', 'corp']) if (input[flag] !== undefined && typeof input[flag] !== 'boolean') throw new FindError('Filters must be true or false.', 400)
  if (input.limit !== undefined && (typeof input.limit !== 'number' || !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 20)) throw new FindError('Choose a limit from 1 to 20.', 400)
  if (input.sources !== undefined && (!Array.isArray(input.sources) || !input.sources.length || input.sources.some((s) => s !== 'bsc' && s !== 'mcp-registry'))) throw new FindError('Choose bsc or mcp-registry as sources.', 400)
  return { task: input.task.trim(), protocol: input.protocol as FindRequest['protocol'], live: input.live as boolean | undefined, free: input.free as boolean | undefined, kyc: input.kyc as boolean | undefined, corp: input.corp as boolean | undefined, limit: input.limit as number | undefined, ...(input.sources ? { sources: [...new Set(input.sources as NonNullable<FindRequest['sources']>)] } : {}) }
}
export function findQuery(params: URLSearchParams) {
  const input: Record<string, unknown> = { task: params.get('task') ?? '' }
  if (params.has('protocol')) input.protocol = params.get('protocol')
  if (params.has('limit')) input.limit = Number(params.get('limit'))
  if (params.has('sources')) input.sources = params.get('sources')!.split(',')
  for (const flag of ['live', 'free', 'kyc', 'corp']) if (params.has(flag)) {
    if (!['0', '1'].includes(params.get(flag)!)) throw new FindError('Filters must be 1 or 0.', 400)
    input[flag] = params.get(flag) === '1'
  }
  return parseFind(input)
}
export async function callBody(request: Request) {
  let raw: string | null
  try { raw = await boundedText(request.body, 65_536) } catch { throw new FindError('Send a valid JSON object.', 400) }
  if (raw === null) throw new FindError('Keep the request under 64 KB.', 400)
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { throw new FindError('Send a valid JSON object.', 400) }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new FindError('Send a valid JSON object.', 400)
  return object(parsed)
}
// shortcut: visitor rate limits are per-instance; move to Vercel Firewall rate limits before production.
const visitors = new Map<string, { at: number; count: number }>()
export function rateLimit(headers: Headers, kind: 'find' | 'call') {
  const now = Date.now(), key = `${kind}:${(headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown').slice(0, 100)}`
  for (const [key, value] of visitors) if (now - value.at >= 60_000) visitors.delete(key)
  const value = visitors.get(key) ?? { at: now, count: 0 }
  const limit = kind === 'find' ? FIND_PER_MINUTE : PLANS.anonymous.callsPerMinute
  const usage = { limit, remaining: Math.max(0, limit - value.count), reset: Math.max(1, Math.ceil((60_000 - now + value.at) / 1000)) }
  if (value.count >= limit) throw new FindError(`Rate limit reached; try again in ${Math.max(1, Math.ceil((60_000 - now + value.at) / 1000))} s.`, 429, usage)
  if (!visitors.has(key) && visitors.size >= 10_000) throw new FindError('Rate limit reached; try again in 60 s.', 429, { ...usage, remaining: 0 })
  value.count++; visitors.set(key, value)
  return { ...usage, remaining: limit - value.count }
}
