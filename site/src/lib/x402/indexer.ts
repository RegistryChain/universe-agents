import { kycHolders } from '@/lib/bsc/kyc'
import { boundedText } from '@/lib/find/safeFetch'
import { agentResources } from './agents'
import { buildCatalogue, parseResource, refreshMeta, summarize, hasKyc, type Catalogue, type Resource } from './catalogue'
import { checkEndpoint, reconcile } from './check'
import { indexPath, readLarge, saveCatalogue } from './store'
import type { PaidEndpoint } from './types'
import { CatalogueError, chunks, count, object, UA } from './shared'
import { endpointPrice, optionPrice, networkName } from './tokens'
export const DISCOVERY = 'https://api.cdp.coinbase.com/platform/v2/x402/discovery/resources'
export async function discoveryPage(offset: number, deadline: number) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (Date.now() + 1000 >= deadline) throw new Error('Discovery time budget expired.')
      const res = await fetch(`${DISCOVERY}?limit=1000&offset=${offset}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(Math.max(1, Math.min(20_000, deadline - Date.now()))), redirect: 'error', cache: 'no-store' })
      if (!res.ok) throw new Error('Discovery page failed.')
      const raw = await boundedText(res.body, 24 * 1024 * 1024)
      if (raw === null) throw new Error('Discovery page is too large.')
      const page = object(JSON.parse(raw)), pagination = object(page.pagination), total = count(pagination.total)
      if (!Array.isArray(page.items) || total === null || total > 200_000 || pagination.limit !== 1000 || pagination.offset !== offset) throw new Error('Discovery page is malformed.')
      if (page.items.length === 0 && offset < total || page.items.length > 1000) throw new Error('Discovery page is incomplete.')
      return { items: page.items as unknown[], total }
    } catch (e) { if (attempt === 2 || Date.now() >= deadline) throw e }
  }
  throw new Error('Discovery page failed.')
}
export async function crawl(deadline = Date.now() + 150_000) {
  const first = await discoveryPage(0, deadline), pages = Math.max(1, Math.ceil(first.total / 1000)), resources: Resource[] = []
  let failed = 0, fetched = first.items.length
  const parse = async (items: unknown[]) => { await chunks(items, 100, async item => { const r = await parseResource(item); if (r) resources.push(r) }) }
  await parse(first.items)
  await chunks(Array.from({ length: pages - 1 }, (_, i) => (i + 1) * 1000), 4, async offset => {
    try { const page = await discoveryPage(offset, deadline); fetched += page.items.length; await parse(page.items) } catch { failed++ }
  })
  if (failed / pages > 0.05) throw new CatalogueError('Too many discovery pages failed. The previous catalogue was kept.')
  return { resources, pages, failed, fetched, reported: first.total }
}
const BATCH_FRESH_MS = 24 * 60 * 60_000
function batchRounds(c: Catalogue, now = Date.now()): PaidEndpoint[][] {
  const services = [...c.services].sort((a,b) => Number(b.source === 'bsc') - Number(a.source === 'bsc') || Number(b.acceptsBnb) - Number(a.acceptsBnb) || (b.calls30d ?? 0) - (a.calls30d ?? 0) || a.id.localeCompare(b.id))
  const rounds: PaidEndpoint[][] = [], seen = new Set<string>(), fresh = new Set(Object.values(c.endpoints).flat().filter(e => {
    const at = Date.parse(e.verification.checkedAt ?? '')
    return at <= now && now - at < BATCH_FRESH_MS
  }).map(e => e.id))
  for (const s of services) {
    const endpoints = [...(c.endpoints[s.id] ?? [])].sort((a,b) => (b.usage.calls30d ?? 0) - (a.usage.calls30d ?? 0) || a.id.localeCompare(b.id))
    let round = endpoints.filter(e => fresh.has(e.id)).length
    for (const e of endpoints.filter(e => !fresh.has(e.id))) {
      const group = rounds[round++] ??= []
      group.push(e)
    }
  }
  let remaining = 2000
  return Array.from(rounds, group => (group ?? []).filter(e => {
    if (!remaining || seen.has(e.id)) return false
    seen.add(e.id); remaining--; return true
  })).filter(group => group.length)
}
export function batchOrder(c: Catalogue): PaidEndpoint[] { return batchRounds(c).flat() }
export async function restoreChecks(c: Catalogue) {
  const prior = await readLarge<Catalogue['meta']>(`${indexPath}meta.json`)
  if (!prior) return
  const byId = new Map<string, PaidEndpoint[]>()
  for (const endpoint of Object.values(c.endpoints).flat()) byId.set(endpoint.id,[...(byId.get(endpoint.id) ?? []),endpoint])
  await chunks(Array.from({length:64},(_,i)=>i),4,async i => {
    const shard = await readLarge<Record<string,PaidEndpoint[]>>(`${indexPath}e-${i.toString(16).padStart(2,'0')}.json`)
    for (const endpoints of Object.values(shard ?? {})) for (const old of endpoints) {
      for (const endpoint of byId.get(old.id) ?? []) {
        if ((Date.parse(old.verification.checkedAt ?? '') || 0) >= (Date.parse(endpoint.verification.checkedAt ?? '') || 0)) endpoint.verification = reconcile({url:endpoint.url,method:endpoint.method,raw:null,verification:old.verification},endpoint.options).verification
      }
    }
  })
  updateServices(c)
}
export async function runBatch(c: Catalogue, deadline: number, check = checkEndpoint) {
  const answers = new Map<string, PaidEndpoint['verification']>()
  let completed = 0
  for (const pending of batchRounds(c)) {
    const active = new Set<Promise<void>>(), hosts = new Map<string, number>()
    while ((pending.length || active.size) && Date.now() + 10_000 < deadline) {
      while (active.size < 16) {
        const i = pending.findIndex(e => (hosts.get(new URL(e.url).host) ?? 0) < 2)
        if (i < 0) break
        const [endpoint] = pending.splice(i, 1), host = new URL(endpoint.url).host
        hosts.set(host, (hosts.get(host) ?? 0) + 1)
        const job = check(endpoint, BATCH_FRESH_MS).then(answer => { answers.set(endpoint.id, answer.verification); completed++ }).catch(() => { /* Keep prior evidence when a check cannot be stored. */ }).finally(() => { hosts.set(host, hosts.get(host)! - 1); active.delete(job) })
        active.add(job)
      }
      if (active.size) await Promise.race(active)
      else break
    }
    await Promise.all(active)
    if (Date.now() + 10_000 >= deadline) break
  }
  for (const s of c.services) {
    for (const e of c.endpoints[s.id]) {
      const v = answers.get(e.id); if (!v) continue
      e.verification = reconcile({url:e.url,method:e.method,raw:null,verification:v},e.options).verification
    }
  }
  updateServices(c); return completed
}
function updateServices(c: Catalogue) {
  for (const s of c.services) {
    if (s.source === 'bsc') {
      const endpoints = c.endpoints[s.id]
      for (const e of endpoints) if (e.verification.options?.length) { e.options = e.verification.options; e.price = endpointPrice(e.options) }
      const prices = endpoints.flatMap(e => e.options.map(optionPrice).filter((p): p is number => p !== null))
      s.networks = [...new Set(endpoints.flatMap(e => e.options.map(o => networkName(o.network))))]; s.acceptsBnb = s.networks.includes('BNB Chain')
      s.wallets = [...new Set(endpoints.flatMap(e => e.options.map(o => o.payTo.toLowerCase())).filter(w => /^0x[0-9a-f]{40}$/.test(w)))]
      s.payToKyc = hasKyc(s.wallets, new Set(c.meta.kyc)); s.priceMin = prices.length ? Math.min(...prices) : null; s.priceMax = prices.length ? Math.max(...prices) : null; s.currency = prices.length ? 'USD' : null
    }
    summarize(s, c.endpoints[s.id])
  }
  refreshMeta(c)
}
let indexing = false
export async function reindex() {
  if (indexing) throw new CatalogueError('The catalogue is already being rebuilt.', 429)
  indexing = true
  const start = Date.now(), deadline = start + 275_000
  try {
    const [discovery, agents] = await Promise.all([crawl(start + 150_000), agentResources()])
    const c = buildCatalogue([...discovery.resources, ...agents]), wallets = [...new Set(c.services.flatMap(s => s.wallets))], holders = new Set<string>()
    await chunks(wallets.reduce<string[][]>((groups, wallet, i) => { if (i % 500 === 0) groups.push([]); groups.at(-1)!.push(wallet); return groups }, []), 2, async group => { for (const wallet of await kycHolders(group)) holders.add(wallet) })
    c.meta.kyc = [...holders]; for (const s of c.services) s.payToKyc = hasKyc(s.wallets, holders)
    await restoreChecks(c)
    await saveCatalogue(c)
    const checked = process.env.X402_CHECKS === 'off' ? 0 : await runBatch(c, deadline - 20_000)
    const newWallets = c.services.filter(s => s.source === 'bsc').flatMap(s => s.wallets)
    for (const wallet of await kycHolders(newWallets)) holders.add(wallet)
    c.meta.kyc = [...holders]; for (const s of c.services) s.payToKyc = hasKyc(s.wallets, holders)
    await saveCatalogue(c)
    return { ...c.meta.stats, pages: discovery.pages, failedPages: discovery.failed, fetched: discovery.fetched, checked, durationMs: Date.now() - start }
  } finally { indexing = false }
}
