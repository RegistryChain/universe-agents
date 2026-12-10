import { boundedText } from '@/lib/find/safeFetch'
export const UA = 'OpenAgent/0.1 (+https://openagent.ing)'
export const object = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}
export const text = (v: unknown, max = 2000) => typeof v === 'string' ? v.trim().slice(0, max) : ''
export const count = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null
export const evm = (v: string) => /^0x[0-9a-f]{40}$/i.test(v)
export const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']
export function httpsUrl(v: unknown): string | null {
  try { if (typeof v !== 'string' || v.length > 4096) return null; const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null } catch { return null }
}
export class CatalogueError extends Error {
  constructor(message: string, readonly status = 503) { super(message) }
}
export function response(value: unknown, status = 200) { return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } }) }
export async function route(run: () => Promise<unknown>) {
  try { return response(await run()) } catch (e) { return response({ error: e instanceof CatalogueError ? e.message : 'The catalogue is unavailable. Try again shortly.' }, e instanceof CatalogueError ? e.status : 503) }
}
// shortcut: per-instance; move to Vercel Firewall rate limits before production.
const visits = new Map<string, { at: number; n: number }>()
export function rateLimit(request: Request, checks = false) {
  const now = Date.now(), key = `${checks ? 'check' : 'read'}:${(request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown').slice(0, 128)}`
  for (const [k, v] of visits) if (now - v.at >= 60_000) visits.delete(k)
  const v = visits.get(key) ?? { at: now, n: 0 }
  if (v.n >= (checks ? 6 : 30) || !visits.has(key) && visits.size >= 50_000) throw new CatalogueError('Too many requests. Try again in a minute.', 429)
  v.n++; visits.set(key, v)
}
export function checksEnabled() { if (process.env.X402_CHECKS === 'off') throw new CatalogueError('Endpoint checks are switched off.') }
export async function jsonBody(request: Request, fields: string[]) {
  const raw = await boundedText(request.body, 8192)
  if (raw === null) throw new CatalogueError('Keep the request under 8 KB.', 400)
  let value: unknown
  try { value = JSON.parse(raw) } catch { throw new CatalogueError('Send valid JSON.', 400) }
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !fields.includes(k))) throw new CatalogueError(`Use only the ${fields.join(', ')} fields.`, 400)
  return object(value)
}
export async function chunks<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) {
    const results = await Promise.allSettled(items.slice(i, i + size).map(run))
    const failure = results.find(r => r.status === 'rejected')
    if (failure?.status === 'rejected') throw failure.reason
  }
}
