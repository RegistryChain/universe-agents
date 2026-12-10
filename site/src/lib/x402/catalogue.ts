import { safeId } from '@/lib/find/store'
import type { Category, PaidEndpoint, PaidService, Param, ServicesAnswer } from './types'
import { count, httpsUrl, methods, object, text } from './shared'
import { endpointPrice, optionPrice, payOptions } from './tokens'
export const categories: Category[] = ['Data', 'Search', 'Inference', 'Media', 'Infra', 'Social', 'Storage', 'Trading', 'Travel', 'Other']
export type IndexedService = PaidService & { words: string[]; wallets: string[] }
export type Catalogue = { services: IndexedService[]; endpoints: Record<string, PaidEndpoint[]>; meta: { indexedAt: string; stats: ServicesAnswer['stats']; facets: ServicesAnswer['facets']; kyc: string[] } }
export type Resource = { endpoint: PaidEndpoint; host: string; name: string; image: string; tags: string[]; source: 'bazaar' | 'bsc'; agentId: string | null }
export function categoryOf(value: string): Category {
  // shortcut: keyword rules; replace with the catalogue's own categories if it starts publishing them.
  const rules: [Category, RegExp][] = [
    ['Travel', /\b(travel|flight|hotel|booking|tourism)\b/i], ['Trading', /\b(trading|swap|defi|token|crypto|price|stock|forex|wallet)\b/i],
    ['Storage', /\b(storage|ipfs|upload|bucket|file hosting)\b/i], ['Social', /\b(social|twitter|tweet|farcaster|linkedin|reddit)\b/i],
    ['Media', /\b(image|video|audio|music|speech|render|transcri\w*)\b/i], ['Inference', /\b(inference|llm|model|completion|embedding|chatbot|reasoning)\b/i],
    ['Search', /\b(search|crawl|scrape|lookup|research)\b/i], ['Infra', /\b(infra\w*|hosting|compute|deploy|dns|rpc|monitor\w*)\b/i], ['Data', /\b(data|weather|analytics|statistics|dataset|news)\b/i],
  ]
  return rules.find(([, re]) => re.test(value))?.[0] ?? 'Other'
}
export function paramsOf(raw: unknown): Param[] {
  const bazaar = object(raw), input = object(object(bazaar.info).input), schema = object(object(object(bazaar.schema).properties).input), properties = object(schema.properties)
  const result: Param[] = []
  for (const [key, location] of [['queryParams', 'query'], ['body', 'body'], ['pathParams', 'path'], ['headers', 'header']] as const) {
    const example = object(input[key]), spec = object(properties[key]), inline = object(example.properties), fields = { ...inline, ...object(spec.properties) }
    const names = [...new Set([...Object.keys(fields), ...Object.keys(example).filter(k => !['properties', 'required', 'type'].includes(k))])]
    const required = Array.isArray(spec.required) ? spec.required : Array.isArray(example.required) ? example.required : []
    for (const name of names.slice(0, 100)) {
      const p = object(fields[name]), fallback = object(example[name]), value = p.example ?? fallback.example ?? (fallback.type ? undefined : example[name])
      result.push({ name: name.slice(0, 120), in: location, type: text(p.type ?? fallback.type, 80) || (Array.isArray(value) ? 'array' : typeof value === 'object' ? 'object' : typeof value), required: required.includes(name) || p.required === true || fallback.required === true, description: text(p.description ?? fallback.description, 1000), ...(value !== undefined && JSON.stringify(value).length <= 2048 ? { example: value } : {}) })
    }
  }
  return result
}
export async function parseResource(raw: unknown): Promise<Resource | null> {
  const r = object(raw), url = httpsUrl(r.resource)
  if (!url) return null
  const declared = object(object(r.extensions).bazaar), legacy = object(object(Array.isArray(r.accepts) ? r.accepts[0] : null).outputSchema), bazaar = Object.keys(declared).length ? declared : { info: legacy }, input = object(object(bazaar.info).input), method = text(input.method, 20).toUpperCase() || 'GET'
  if (!methods.includes(method)) return null
  const options = await payOptions(r.accepts), quality = object(r.quality), lastUpdated = text(r.lastUpdated, 50)
  return {
    host: new URL(url).host, name: text(r.serviceName, 100), image: httpsUrl(r.iconUrl) ?? '', tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === 'string').slice(0, 30).map(t => t.slice(0, 80)) : [], source: 'bazaar', agentId: null,
    endpoint: { id: safeId(`${method} ${url}`), url, method, description: text(r.description), options, price: endpointPrice(options), params: paramsOf(bazaar), lastUpdated: lastUpdated && Number.isFinite(Date.parse(lastUpdated)) ? lastUpdated : null, usage: { calls30d: count(quality.l30DaysTotalCalls), payers30d: count(quality.l30DaysUniquePayers) }, verification: { status: 'unchecked' } },
  }
}
export function allWallets(endpoints: PaidEndpoint[]) { return [...new Set(endpoints.flatMap(e => e.options.map(o => o.payTo)).filter(a => /^0x[0-9a-f]{40}$/i.test(a)).map(a => a.toLowerCase()))] }
export const hasKyc = (wallets: string[], holders: Set<string>) => wallets.length > 0 && wallets.every(w => holders.has(w.toLowerCase()))
function common(values: string[]) {
  const counts = new Map<string, number>(); for (const value of values.filter(Boolean)) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}
export function summarize(service: IndexedService, endpoints: PaidEndpoint[]) {
  service.verified = endpoints.filter(e => e.verification.status === 'verified').length
  service.checked = endpoints.filter(e => e.verification.status !== 'unchecked').length
  service.lastChecked = endpoints.flatMap(e => e.verification.checkedAt ? [e.verification.checkedAt] : []).sort().at(-1) ?? null
}
export function buildCatalogue(resources: Resource[], holders = new Set<string>(), at = new Date().toISOString()): Catalogue {
  const groups = new Map<string, Resource[]>()
  for (const r of resources) {
    const id = safeId(`${r.source}:${r.agentId ?? ''}:${r.host}`)
    const group = groups.get(id) ?? []; group.push(r); groups.set(id, group)
  }
  const services: IndexedService[] = [], endpoints: Record<string, PaidEndpoint[]> = {}
  for (const [id, group] of groups) {
    const first = group[0], full = [...new Map(group.map(r => [r.endpoint.id, r.endpoint])).values()].sort((a, b) => (b.usage.calls30d ?? 0) - (a.usage.calls30d ?? 0))
    const names = [...new Set(group.map(r => r.name).filter(Boolean))], prices = full.flatMap(e => e.options.map(optionPrice).filter((p): p is number => p !== null)), calls = full.flatMap(e => e.usage.calls30d === null ? [] : [e.usage.calls30d]), tags = [...new Set(group.flatMap(r => r.tags))].slice(0, 50), networks = [...new Set(full.flatMap(e => e.options.map(o => o.network)))], wallets = allWallets(full)
    const words = new Map<string, number>()
    for (const e of full) for (const w of e.description.toLowerCase().match(/[a-z0-9]{3,30}/g) ?? []) words.set(w, (words.get(w) ?? 0) + 1)
    const service: IndexedService = { id, source: first.source, name: names.length === 1 ? names[0] : first.host.replace(/^(www\.|api\.)/, ''), domain: first.host, description: common(full.map(e => e.description)).slice(0, 200), image: group.find(r => r.image)?.image ?? '', category: categoryOf(`${tags.join(' ')} ${full.map(e => `${e.url} ${e.description}`).join(' ')}`), tags, networks, endpointCount: full.length, priceMin: prices.length ? prices.reduce((a,b) => Math.min(a,b), Infinity) : null, priceMax: prices.length ? prices.reduce((a,b) => Math.max(a,b), -Infinity) : null, currency: prices.length ? 'USD' : null, calls30d: calls.length ? calls.reduce((a, b) => a + b, 0) : null, verified: 0, checked: 0, lastChecked: null, acceptsBnb: networks.includes('eip155:56'), payToKyc: hasKyc(wallets, holders), agentId: first.agentId, wallets, words: [...words].sort((a,b) => b[1] - a[1]).slice(0, 100).map(([w]) => w) }
    endpoints[id] = full.slice(0, 300); services.push(service)
  }
  const catalogue = { services, endpoints, meta: { indexedAt: at, stats: {} as ServicesAnswer['stats'], facets: { categories: {}, networks: {} }, kyc: [...holders] } }
  refreshMeta(catalogue); return catalogue
}
export function facets(services: PaidService[]): ServicesAnswer['facets'] {
  const categories: Record<string, number> = {}, networks: Record<string, number> = {}
  for (const s of services) { categories[s.category] = (categories[s.category] ?? 0) + 1; for (const n of s.networks) networks[n] = (networks[n] ?? 0) + 1 }
  return { categories, networks }
}
export function refreshMeta(c: Catalogue) {
  c.meta.facets = facets(c.services)
  c.meta.stats = { services: c.services.length, endpoints: c.services.reduce((n, s) => n + s.endpointCount, 0), verified: c.services.reduce((n, s) => n + s.verified, 0), acceptBnb: c.services.filter(s => s.acceptsBnb).length, agentCorps: new Set(c.services.filter(s => s.source === 'bsc').map(s => s.agentId)).size, indexedAt: c.meta.indexedAt }
}
export function publicService({ words, wallets, ...service }: IndexedService): PaidService { void words; void wallets; return service }
