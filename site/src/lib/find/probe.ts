import { checkStatus, EndpointError, listTools } from './mcpClient'
import { abortable, boundedText, RESPONSE_LIMIT, safeFetch } from './safeFetch'
import { object, text } from './shared'
import { readBlob, safeId, writeBlob } from './store'
import type { Liveness, Price, Resource, Skill, Tool } from './types'
export { livenessScore } from './rank'
export type Probe = { v: 1; endpoint: string; last: Liveness & { tools?: Tool[]; skills?: Skill[]; price?: Price }; history: { at: string; ok: boolean; ms: number }[] }
export const fresh = (p: Probe | null, r: Resource, now = Date.now(), maxAge = 600_000): boolean => !!p && p.v === 1 && p.endpoint === (r.endpoints.mcp ?? r.endpoints.a2a) && now - Date.parse(p.last.checkedAt ?? '') >= 0 && now - Date.parse(p.last.checkedAt ?? '') < maxAge
export const storedProbe = (r: Resource) => readBlob<Probe>(`probes/${safeId(r.id)}.json`)
export function applyProbe(r: Resource, p: Probe): Resource {
  const { tools, skills = [], price, ...liveness } = p.last
  return { ...r, liveness, ...(tools ? { tools } : {}), skills: [...r.skills, ...skills], price: price?.kind === 'x402' ? price : liveness.status === 'asks-payment' ? { kind: 'x402' } : r.price }
}
export function historyAfter(old: Probe | null, at: string, ok: boolean, ms: number) {
  return [...(old?.history ?? []), { at, ok, ms }].sort((a, b) => a.at.localeCompare(b.at)).slice(-20)
}
async function a2a(endpoint: string): Promise<Skill[]> {
  const base = new URL(endpoint), origin = base.origin
  const nested = new URL(base.href)
  nested.pathname = `${base.pathname.replace(/\/$/, '')}/.well-known/agent-card.json`; nested.search = ''; nested.hash = ''
  const paths = /(?:agent|agent-card)\.json$/.test(base.pathname) ? [base.href] : [nested.href, `${origin}/.well-known/agent-card.json`, `${origin}/.well-known/agent.json`]
  const signal = AbortSignal.timeout(8000)
  let failure: unknown
  for (const path of [...new Set(paths)]) {
    try {
      const response = await safeFetch(path, { signal }); await checkStatus(response, signal)
      const raw = await abortable(boundedText(response.body, RESPONSE_LIMIT), signal)
      if (raw === null) throw new Error('Agent card is too large.')
      const card = object(JSON.parse(raw))
      if (!text(card.name)) throw new Error('Agent card has no name.')
      return (Array.isArray(card.skills) ? card.skills.slice(0, 60) : []).flatMap((entry): Skill[] => {
        const skill = object(entry), name = text(skill.name ?? skill.id, 128)
        return name ? [{ text: `${name}: ${text(skill.description, 400)}`, grade: 'probed', ref: `a2a:${text(skill.id, 128) || name}` }] : []
      })
    } catch (error) { if (error instanceof EndpointError && error.status !== 'down') throw error; failure = error }
  }
  throw failure
}
export async function probe(r: Resource, old?: Probe | null): Promise<Probe> {
  if (!r.endpoints.mcp && !r.endpoints.a2a) return { v: 1, endpoint: '', last: { status: 'unchecked', error: 'No MCP or A2A endpoint is published.' }, history: [] }
  const previous = old === undefined ? await storedProbe(r) : old
  if (previous && fresh(previous, r)) return previous
  const started = Date.now(), endpoint = r.endpoints.mcp ?? r.endpoints.a2a ?? ''
  let last: Probe['last']
  try {
    if (r.endpoints.mcp) {
      const tools = await listTools(r.endpoints.mcp)
      last = { status: 'live', tools, skills: tools.map((t) => ({ text: `${t.name.replace(/[_-]/g, ' ')}: ${t.description ?? ''}`, grade: 'probed', ref: `mcp:${t.name}` })) }
    } else if (r.endpoints.a2a) last = { status: 'live', skills: await a2a(r.endpoints.a2a) }
    else last = { status: 'unchecked', error: 'No MCP or A2A endpoint is published.' }
  } catch (error) {
    last = { status: error instanceof EndpointError ? error.status : 'down', error: error instanceof EndpointError ? error.message : 'Endpoint did not answer a valid probe.', ...(error instanceof EndpointError && error.price ? { price: error.price } : {}) }
  }
  const at = new Date().toISOString(), ms = Date.now() - started
  const history = historyAfter(previous?.endpoint === endpoint ? previous : null, at, last.status === 'live', ms)
  const result: Probe = { v: 1, endpoint, last: { ...last, checkedAt: at, latencyMs: ms, checks: history.length, answered: history.filter((h) => h.ok).length }, history }
  await writeBlob(`probes/${safeId(r.id)}.json`, result, true)
  return result
}
