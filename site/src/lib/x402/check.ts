import { abortable, boundedText, checkUrl } from '@/lib/find/safeFetch'
import { readBlob, writeBlob } from '@/lib/find/store'
import type { PaidEndpoint, PayOption, Verification, VerifyAnswer } from './types'
import { methods, object, UA } from './shared'
import { payOptions } from './tokens'
export type Check = { v: 1; last: VerifyAnswer; history: { at: string; status: Verification['status']; ms: number }[] }
export async function requestEndpoint(raw: string, method: string, signal: AbortSignal): Promise<Response> {
  let target = raw
  for (let i = 0; i <= 2; i++) {
    const url = await checkUrl(target, signal), body = ['POST', 'PUT', 'PATCH'].includes(method) ? '{}' : undefined
    const response = await fetch(url, { method, body, headers: { 'user-agent': UA, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, signal, redirect: 'manual', credentials: 'omit', cache: 'no-store' })
    if (![301, 302, 303, 307, 308].includes(response.status)) return response
    await response.body?.cancel()
    const location = response.headers.get('location')
    if (!location || i === 2) throw new Error('Endpoint redirected too many times.')
    target = new URL(location, url).href
    if (response.status === 303 || [301, 302].includes(response.status) && method === 'POST') method = 'GET'
  }
  throw new Error('Endpoint redirect failed.')
}
export async function demand(header: string | null, body: string | null): Promise<{ options: PayOption[]; raw: string | null }> {
  const candidates: string[] = []
  if (header && header.length <= 350_000 && /^[A-Za-z0-9+/_=-]+$/.test(header)) candidates.push(Buffer.from(header, 'base64').toString('utf8'))
  if (body !== null) candidates.push(body)
  for (const raw of candidates) {
    try { const options = await payOptions(object(JSON.parse(raw)).accepts); if (options.length) return { options, raw } } catch { /* A broken header can still have a valid v1 body. */ }
  }
  return { options: [], raw: body }
}
export function sameOption(a: PayOption, b: PayOption) {
  const canonical = (s: string) => a.network.startsWith('eip155:') ? s.toLowerCase() : s
  return a.network === b.network && canonical(a.asset) === canonical(b.asset) && canonical(a.payTo) === canonical(b.payTo) && a.amountRaw === b.amountRaw && a.scheme === b.scheme
}
export async function verifyEndpoint(url: string, method: string, listed: PayOption[] = []): Promise<VerifyAnswer> {
  const start = Date.now(), signal = AbortSignal.timeout(8000)
  let verification: Verification, raw: string | null = null
  try {
    if (!methods.includes(method)) throw new Error('Unsupported HTTP method.')
    const res = await requestEndpoint(url, method, signal)
    const body = await boundedText(res.body, 256 * 1024)
    if (res.status === 402) {
      const parsed = await abortable(demand(res.headers.get('payment-required'), body), signal); raw = parsed.raw
      const matched = !listed.length || parsed.options.some(a => listed.some(b => sameOption(a, b)))
      verification = { status: parsed.options.length && matched ? 'verified' : 'changed', options: parsed.options, ...(!parsed.options.length ? { note: 'HTTP 402 did not contain a readable x402 demand.' } : !listed.length ? { note: 'valid x402 demand' } : !matched ? { note: 'The payment demand differs from the listed options.' } : {}) }
    } else if (res.ok) verification = { status: 'no-payment-asked', note: 'The endpoint answered without asking for payment.' }
    else verification = { status: 'down', note: `The endpoint answered HTTP ${res.status}.` }
  } catch { verification = { status: 'down', note: signal.aborted ? 'The endpoint timed out.' : 'The endpoint could not be reached safely.' } }
  return { url, method, verification: { ...verification, checkedAt: new Date().toISOString(), latencyMs: Date.now() - start }, raw }
}
export const checkPath = (id: string) => `x402/check/${id}.json`
export const storedCheck = (id: string) => readBlob<Check>(checkPath(id))
export function fresh(check: Check | null, age: number) { const t = Date.parse(check?.last.verification.checkedAt ?? ''); return Number.isFinite(t) && Date.now() >= t && Date.now() - t < age }
const running = new Map<string, Promise<VerifyAnswer>>()
export async function checkEndpoint(endpoint: PaidEndpoint, age = 6 * 60 * 60_000): Promise<VerifyAnswer> {
  const pending = running.get(endpoint.id); if (pending) return reconcile(await pending, endpoint.options)
  const run = (async () => {
    const old = await storedCheck(endpoint.id)
    if (fresh(old, age)) return reconcile(old!.last, endpoint.options)
    const last = await verifyEndpoint(endpoint.url, endpoint.method, endpoint.options), v = last.verification
    const history = [{ at: v.checkedAt!, status: v.status, ms: v.latencyMs! }, ...(old?.history ?? [])].slice(0, 20)
    // Raw endpoint text is returned to the caller but is not retained as catalogue evidence.
    await writeBlob(checkPath(endpoint.id), { v: 1, last: { ...last, raw: null }, history } satisfies Check, true)
    return last
  })()
  running.set(endpoint.id, run)
  try { return reconcile(await run, endpoint.options) } finally { running.delete(endpoint.id) }
}
export function reconcile(answer: VerifyAnswer, listed: PayOption[]): VerifyAnswer {
  const v = answer.verification
  if (!['verified', 'changed'].includes(v.status) || !v.options?.length) return answer
  const matched = !listed.length || v.options.some(a => listed.some(b => sameOption(a, b)))
  return { ...answer, verification: { ...v, status: matched ? 'verified' : 'changed', note: !listed.length ? 'valid x402 demand' : matched ? undefined : 'The payment demand differs from the listed options.' } }
}
export async function withStoredCheck(endpoint: PaidEndpoint): Promise<PaidEndpoint> {
  const stored = await storedCheck(endpoint.id)
  return stored ? { ...endpoint, verification: reconcile(stored.last, endpoint.options).verification } : endpoint
}
