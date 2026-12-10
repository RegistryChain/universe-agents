import { timingSafeEqual } from 'node:crypto'
import { namesOf } from '@/lib/directory/names'
import { client, CONTRACT } from '@/lib/bsc/config'
import { universeNamesAbi } from '@/lib/bsc/abi'
import { kycHolders } from '@/lib/bsc/kyc'
import { checkUrl } from '@/lib/find/safeFetch'
import { categories, facets, publicService, summarize, type IndexedService } from './catalogue'
import { loadEndpoints, loadIndex } from './store'
import { checkEndpoint, verifyEndpoint, withStoredCheck } from './check'
import { CatalogueError, checksEnabled, chunks, evm, httpsUrl, jsonBody, methods, rateLimit } from './shared'
import { networkName } from './tokens'
import { RANKING_RULE, diverseOrder, sortServices, type Sort } from './ranking'
import type { PayTo, ServiceAnswer, ServicesAnswer } from './types'
export function queryServices(services: IndexedService[], stats: ServicesAnswer['stats'], query: URLSearchParams): ServicesAnswer {
  const q = (query.get('q') ?? '').trim().toLowerCase(), category = query.get('category') ?? '', network = query.get('network') ?? '', source = query.get('source') ?? '', sort = (query.get('sort') || 'featured') as Sort
  const integer = (key: string, fallback: number, min: number, max: number) => { const raw = query.get(key); if (raw === null || raw === '') return fallback; if (!/^\d+$/.test(raw) || Number(raw) < min || Number(raw) > max) throw new CatalogueError(`Use a valid ${key}.`, 400); return Number(raw) }
  const limit = integer('limit', 25, 1, 100), offset = integer('offset', 0, 0, Number.MAX_SAFE_INTEGER)
  if (q.length > 200 || category && !categories.includes(category as never) || network.length > 100 || source && !['bazaar','bsc'].includes(source) || !['featured','price-asc','price-desc','used','checked'].includes(sort) || ['verified','kyc','bnb','declared'].some(k => query.has(k) && !['','0','1'].includes(query.get(k)!))) throw new CatalogueError('Use valid catalogue filters.', 400)
  const base = services.filter(s => (query.get('declared') === '1' ? s.source === 'bsc' && !s.confirmed : s.source !== 'bsc' || s.confirmed) && (!q || [s.name,s.domain,s.description,...s.tags,...s.words].join(' ').toLowerCase().includes(q)) && (!source || s.source === source) && (query.get('verified') !== '1' || s.verified > 0) && (query.get('kyc') !== '1' || s.payToKyc) && (query.get('bnb') !== '1' || s.acceptsBnb))
  const categoryMatch = (s: IndexedService) => !category || s.category === category, networkMatch = (s: IndexedService) => !network || s.networks.some(n => networkName(n) === networkName(network))
  const filtered = base.filter(s => categoryMatch(s) && networkMatch(s)), sorted = sortServices(filtered,sort), ordered = ['featured','used'].includes(sort) ? diverseOrder(sorted,services) : sorted
  return { rankingRule: RANKING_RULE, total: filtered.length, services: ordered.slice(offset,offset+limit).map(publicService), facets: { categories: facets(base.filter(networkMatch)).categories, networks: facets(base.filter(categoryMatch)).networks }, stats }
}
export async function listServices(request: Request) {
  rateLimit(request); const index = await loadIndex(); return queryServices(index.services,index.meta.stats,new URL(request.url).searchParams)
}
export function validId(value: unknown): value is string { return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) }
async function resolveService(id: unknown) {
  if (!validId(id)) throw new CatalogueError('Use a valid service id.',400)
  const index = await loadIndex(), service = index.services.find(s => s.id === id)
  if (!service) throw new CatalogueError('That service was not found.',404)
  return { service: structuredClone(service), endpoints: await loadEndpoints(id) }
}
export async function payToDetails(endpoints: ServiceAnswer['endpoints']): Promise<PayTo[]> {
  const payees = new Map<string, PayTo>()
  for (const e of endpoints) for (const o of e.verification.options?.length ? e.verification.options : e.options) {
    const key = evm(o.payTo) ? o.payTo.toLowerCase() : o.payTo, row = payees.get(key) ?? { address: o.payTo, networks: [], kyc: null, name: null, agentId: null }
    const name = networkName(o.network)
    if (!row.networks.includes(name)) row.networks.push(name); payees.set(key,row)
  }
  const wallets = [...payees.keys()].filter(evm), [holders, names] = await Promise.all([kycHolders(wallets).catch(() => null), namesOf(wallets)])
  await chunks(wallets, 8, async wallet => {
    const row = payees.get(wallet)!, name = names[wallet]?.handle
    row.kyc = holders === null ? null : holders.has(wallet); row.name = name ? `${name}.ai` : null
    if (name && CONTRACT) {
      try {
        const [holder,,id,linked] = await client.readContract({ address: CONTRACT, abi: universeNamesAbi, functionName: 'resolve', args: [name] })
        if (linked && holder.toLowerCase() === wallet) row.agentId = id.toString()
      } catch { /* A name is still useful when the linked agent cannot be read. */ }
    }
  })
  return [...payees.values()]
}
export async function serviceDetails(request: Request, id: string): Promise<ServiceAnswer> {
  rateLimit(request); const { service, endpoints } = await resolveService(id)
  const checked = [...endpoints]
  await chunks(checked.map((e,i) => ({e,i})), 8, async ({e,i}) => { checked[i] = await withStoredCheck(e) })
  summarize(service,checked)
  return { service: publicService(service), endpoints: checked, endpointsShown: checked.length, payTo: await payToDetails(checked) }
}
export async function verifyListed(request: Request) {
  rateLimit(request,true); checksEnabled()
  const body = await jsonBody(request,['id','endpoint'])
  if (!validId(body.endpoint)) throw new CatalogueError('Use a valid endpoint id.',400)
  const { endpoints } = await resolveService(body.id), endpoint = endpoints.find(e => e.id === body.endpoint)
  if (!endpoint) throw new CatalogueError('That endpoint was not found.',404)
  return checkEndpoint(endpoint,6 * 60 * 60_000)
}
export async function checkSeller(request: Request) {
  rateLimit(request,true); checksEnabled()
  const body = await jsonBody(request,['url','method']), url = httpsUrl(body.url), method = typeof body.method === 'string' ? body.method.toUpperCase() : 'GET'
  if (!url || body.method !== undefined && typeof body.method !== 'string' || !methods.includes(method)) throw new CatalogueError('Use a public HTTPS URL and a valid HTTP method.',400)
  try { await checkUrl(url,AbortSignal.timeout(8000)) } catch { throw new CatalogueError('Use a public HTTPS endpoint.',400) }
  return verifyEndpoint(url,method)
}
export function authorizeReindex(request: Request) {
  const secret = process.env.CRON_SECRET, given = request.headers.get('authorization') ?? '', expected = secret ? `Bearer ${secret}` : ''
  if (!secret || Buffer.byteLength(given) !== Buffer.byteLength(expected) || !timingSafeEqual(Buffer.from(given),Buffer.from(expected))) throw new CatalogueError('Reindex authorization is required.',401)
}
