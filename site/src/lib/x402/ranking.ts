import type { IndexedService } from './catalogue'
export const RANKING_RULE = "Agent Corporations first, then services with a verified endpoint, then those accepting BNB Chain, then by reported calls in 30 days. Featured and used results keep each operator's first two services in place and move its further services to the end. No payment, plan or sponsorship changes the order."
export function registrableDomain(domain: string) {
  // shortcut: last two labels of the host, wrong for hosts under suffixes like co.uk or workers.dev; use the Public Suffix List if operators start hiding behind them.
  return new URL(`https://${domain}`).hostname.toLowerCase().replace(/\.$/, '').split('.').slice(-2).join('.')
}
export type Sort = 'featured' | 'price-asc' | 'price-desc' | 'used' | 'checked'
export function sortServices(rows: IndexedService[], sort: Sort): IndexedService[] {
  const used = (a: IndexedService, b: IndexedService) => (b.calls30d ?? 0) - (a.calls30d ?? 0)
  return [...rows].sort((a,b) => {
    let n = 0
    if (sort === 'featured') n = Number(b.source === 'bsc') - Number(a.source === 'bsc') || Number(b.verified > 0) - Number(a.verified > 0) || Number(b.acceptsBnb) - Number(a.acceptsBnb) || used(a,b)
    if (sort === 'used') n = used(a,b)
    if (sort === 'checked') n = (b.lastChecked ?? '').localeCompare(a.lastChecked ?? '')
    if (sort === 'price-asc' || sort === 'price-desc') n = a.priceMin === null ? (b.priceMin === null ? 0 : 1) : b.priceMin === null ? -1 : sort === 'price-asc' ? a.priceMin - b.priceMin : (b.priceMax ?? b.priceMin) - (a.priceMax ?? a.priceMin)
    return n || a.id.localeCompare(b.id)
  })
}
export function operators(rows: IndexedService[]) {
  const parent = new Map(rows.map(s => [s.id, s.id])), keys = new Map<string, string>()
  function root(id: string): string {
    let r = id
    while (parent.get(r) !== r) r = parent.get(r)!
    while (parent.get(id) !== id) { const next = parent.get(id)!; parent.set(id,r); id = next }
    return r
  }
  for (const s of rows) {
    for (const key of s.wallets.length ? s.wallets.map(w => `wallet:${w.toLowerCase()}`) : [`domain:${registrableDomain(s.domain)}`]) {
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
