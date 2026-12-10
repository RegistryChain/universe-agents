import type { IndexedService } from './catalogue'
export const RANKING_RULE = "Services with an endpoint verified live come first: Agent Corporations, then services that accept BNB Chain, then the rest. Unverified services follow by reported calls. Each operator's first two services keep their place and its others go to the end. No payment, plan or sponsorship changes the order."
export function registrableDomain(domain: string) {
  // shortcut: last two labels of the host, wrong for hosts under suffixes like co.uk or workers.dev; use the Public Suffix List if operators start hiding behind them.
  return new URL(`https://${domain}`).hostname.toLowerCase().replace(/\.$/, '').split('.').slice(-2).join('.')
}
export type Sort = 'featured' | 'price-asc' | 'price-desc' | 'used' | 'checked'
export function sortServices(rows: IndexedService[], sort: Sort): IndexedService[] {
  const used = (a: IndexedService, b: IndexedService) => (b.calls30d ?? 0) - (a.calls30d ?? 0)
  return [...rows].sort((a,b) => {
    let n = 0
    if (sort === 'featured') n = Number(b.verified > 0) - Number(a.verified > 0) || (a.verified > 0 && b.verified > 0 ? Number(b.source === 'bsc') - Number(a.source === 'bsc') || Number(b.acceptsBnb) - Number(a.acceptsBnb) : 0) || used(a,b)
    if (sort === 'used') n = used(a,b)
    if (sort === 'checked') n = (b.lastChecked ?? '').localeCompare(a.lastChecked ?? '')
    if (sort === 'price-asc' || sort === 'price-desc') n = a.priceMin === null ? (b.priceMin === null ? 0 : 1) : b.priceMin === null ? -1 : sort === 'price-asc' ? a.priceMin - b.priceMin : (b.priceMax ?? b.priceMin) - (a.priceMax ?? a.priceMin)
    return n || a.id.localeCompare(b.id)
  })
}
export function operators(rows: IndexedService[]) {
  return operatorGroups(rows.map(s => ({ id: s.id, keys: s.wallets.length ? s.wallets.map(w => `wallet:${w.toLowerCase()}`) : [`domain:${s.domain ? registrableDomain(s.domain) : s.id}`] })))
}
export function operatorGroups(rows: { id: string; keys: string[] }[]) {
  const parent = new Map(rows.map(s => [s.id, s.id])), keys = new Map<string, string>()
  function root(id: string): string {
    let r = id
    while (parent.get(r) !== r) r = parent.get(r)!
    while (parent.get(id) !== id) { const next = parent.get(id)!; parent.set(id,r); id = next }
    return r
  }
  for (const s of rows) {
    for (const key of s.keys) {
      const seen = keys.get(key)
      if (seen) parent.set(root(s.id), root(seen)); else keys.set(key, s.id)
    }
  }
  return new Map(rows.map(s => [s.id, root(s.id)]))
}
export function diverseOrder(rows: IndexedService[], all: IndexedService[] = rows): IndexedService[] {
  const ids = operators(all), counts = new Map<string, number>(), first: IndexedService[] = [], deferred: IndexedService[] = []
  for (const service of rows) {
    const id = ids.get(service.id)!, count = counts.get(id) ?? 0
    if (count < 2) first.push(service); else deferred.push(service)
    counts.set(id, count + 1)
  }
  return [...first, ...deferred]
}
