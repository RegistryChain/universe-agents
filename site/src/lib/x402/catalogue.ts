import { safeId } from '@/lib/find/store'
import type { Category, PaidEndpoint, PaidService, Param, ServicesAnswer } from './types'
import { count, httpsUrl, methods, object, text } from './shared'
import { endpointPrice, optionPrice, payOptions, networkName } from './tokens'
export const categories: Category[] = ['Data', 'Search', 'Inference', 'Media', 'Infra', 'Social', 'Storage', 'Trading', 'Travel', 'Other']
export type IndexedService = PaidService & { words: string[]; wallets: string[] }
export type Catalogue = { services: IndexedService[]; endpoints: Record<string, PaidEndpoint[]>; meta: { indexedAt: string; stats: ServicesAnswer['stats']; facets: ServicesAnswer['facets']; kyc: string[] } }
export type Resource = { endpoint: PaidEndpoint; host: string; name: string; image: string; tags: string[]; source: 'bazaar' | 'bsc'; agentId: string | null }
export type Declaration = Omit<Resource, 'endpoint'> & { endpoint: null }
const categoryRules: [Category, string[]][] = [
  ['Travel', ['flights', 'airfare', 'hotel', 'hotels', 'tourism', 'itinerary']],
  ['Trading', ['trading', 'defi', 'forex', 'dex', 'swaps', 'token swap', 'orderbook', 'perpetual', 'ohlcv']],
  ['Storage', ['file storage', 'object storage', 'ipfs', 'file hosting', 'blob storage', 'cloud storage', 'key value']],
  ['Social', ['social', 'twitter', 'tweet', 'tweets', 'farcaster', 'linkedin', 'reddit', 'instagram']],
  ['Media', ['image', 'video', 'audio', 'music', 'speech', 'transcription']],
  ['Inference', ['inference', 'embeddings', 'embedding', 'chat completion', 'chat completions', 'text generation', 'language model', 'language models']],
  ['Search', ['search', 'scrape', 'scraping', 'crawl', 'crawler', 'crawling', 'serp']],
  ['Infra', ['infrastructure', 'hosting', 'rpc', 'dns', 'uptime', 'serverless']],
  ['Data', ['weather', 'analytics', 'statistics', 'dataset', 'datasets', 'news', 'wallet', 'balances']],
]
export function categoryOf(value: string, tags: string[] = []): Category {
  // shortcut: conservative English keyword rules; use publisher categories when the discovery feed supplies them.
  const matches = (keyword: string, input: string) => new RegExp(`\\b${keyword}\\b`, 'i').test(input)
  return categoryRules.find(([, keywords]) => keywords.some(k => tags.some(tag => matches(k, tag))) || keywords.filter(k => matches(k, value)).length >= 2)?.[0] ?? 'Other'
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
  service.confirmed ||= endpoints.some(e => e.options.some(o => optionPrice(o) !== null) || !!e.verification.options?.length)
  service.verified = endpoints.filter(e => e.verification.status === 'verified').length
  service.checked = endpoints.filter(e => e.verification.status !== 'unchecked').length
  service.lastChecked = endpoints.flatMap(e => e.verification.checkedAt ? [e.verification.checkedAt] : []).sort().at(-1) ?? null
}
export function buildCatalogue(resources: (Resource | Declaration)[], holders = new Set<string>(), at = new Date().toISOString()): Catalogue {
  const groups = new Map<string, (Resource | Declaration)[]>()
  for (const r of resources) {
    const id = safeId(r.source === 'bsc' ? `bsc:${r.agentId}` : `bazaar::${r.host}`)
    const group = groups.get(id) ?? []; group.push(r); groups.set(id, group)
  }
  const services: IndexedService[] = [], endpoints: Record<string, PaidEndpoint[]> = {}
  for (const [id, group] of groups) {
    const first = group[0], full = [...new Map(group.flatMap(r => r.endpoint ? [[r.endpoint.id, r.endpoint] as const] : [])).values()].sort((a, b) => (b.usage.calls30d ?? 0) - (a.usage.calls30d ?? 0))
    const names = [...new Set(group.map(r => r.name).filter(Boolean))], prices = full.flatMap(e => e.options.map(optionPrice).filter((p): p is number => p !== null)), calls = full.flatMap(e => e.usage.calls30d === null ? [] : [e.usage.calls30d]), tags = [...new Set(group.flatMap(r => r.tags))].slice(0, 50), networks = [...new Set(full.flatMap(e => e.options.map(o => networkName(o.network))))], wallets = allWallets(full)
    const words = new Map<string, number>()
    for (const e of full) for (const w of e.description.toLowerCase().match(/[a-z0-9]{3,30}/g) ?? []) words.set(w, (words.get(w) ?? 0) + 1)
    const service: IndexedService = { id, source: first.source, confirmed: prices.length > 0 || full.some(e => !!e.verification.options?.length), name: names.length === 1 ? names[0] : first.host.replace(/^(www\.|api\.)/, ''), domain: first.host, description: common(full.map(e => e.description)).slice(0, 200), image: group.find(r => r.image)?.image ?? '', category: categoryOf(`${names.join(' ')} ${common(full.map(e => e.description))}`, tags), tags, networks, endpointCount: full.length, priceMin: prices.length ? prices.reduce((a,b) => Math.min(a,b), Infinity) : null, priceMax: prices.length ? prices.reduce((a,b) => Math.max(a,b), -Infinity) : null, currency: prices.length ? 'USD' : null, calls30d: calls.length ? calls.reduce((a, b) => a + b, 0) : null, verified: 0, checked: 0, lastChecked: null, acceptsBnb: networks.includes('BNB Chain'), payToKyc: hasKyc(wallets, holders), agentId: first.agentId, wallets, words: [...words].sort((a,b) => b[1] - a[1]).slice(0, 100).map(([w]) => w) }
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
  const agentCorpsConfirmed = c.services.filter(s => s.source === 'bsc' && s.confirmed).length, agentCorpsDeclared = c.services.filter(s => s.source === 'bsc' && !s.confirmed).length
  c.meta.stats = { services: c.services.length, endpoints: c.services.reduce((n, s) => n + s.endpointCount, 0), verified: c.services.reduce((n, s) => n + s.verified, 0), acceptBnb: c.services.filter(s => s.acceptsBnb).length, agentCorps: agentCorpsConfirmed + agentCorpsDeclared, agentCorpsConfirmed, agentCorpsDeclared, indexedAt: c.meta.indexedAt }
}
export function publicService({ words, wallets, ...service }: IndexedService): PaidService { void words; void wallets; return service }
