import type { PaidService, Verification } from '@/lib/x402/types'

export const PAGE_SIZE = 25
export const sorts = { featured: 'Featured', 'price-asc': 'Price: low to high', 'price-desc': 'Price: high to low', used: 'Most used', checked: 'Recently checked' } as const
export type MarketState = { q: string; category: string; network: string; verified: boolean; kyc: boolean; bnb: boolean; source: '' | 'bazaar' | 'bsc'; sort: keyof typeof sorts; page: number }
export function parseMarketState(raw: Record<string, string | undefined>): MarketState {
  const page = Number(raw.offset ?? 0)
  return { q: raw.q?.trim() ?? '', category: raw.category ?? '', network: raw.network ?? '', verified: raw.verified === '1', kyc: raw.kyc === '1', bnb: raw.bnb === '1', source: raw.source === 'bsc' || raw.source === 'bazaar' ? raw.source : '', sort: raw.sort && Object.hasOwn(sorts, raw.sort) ? raw.sort as MarketState['sort'] : 'featured', page: Number.isSafeInteger(page) && page >= 0 && page <= Math.floor(Number.MAX_SAFE_INTEGER / PAGE_SIZE) ? page : 0 }
}
export function serializeMarketState(state: MarketState) {
  const params = new URLSearchParams()
  for (const key of ['q', 'category', 'network', 'source'] as const) if (state[key]) params.set(key, state[key])
  for (const key of ['verified', 'kyc', 'bnb'] as const) if (state[key]) params.set(key, '1')
  if (state.sort !== 'featured') params.set('sort', state.sort)
  if (state.page) params.set('offset', String(state.page))
  return params.toString()
}
export function servicesUrl(state: MarketState) {
  const params = new URLSearchParams(serializeMarketState(state))
  params.set('limit', String(PAGE_SIZE))
  params.set('offset', String(state.page * PAGE_SIZE))
  return `/api/x402/services?${params}`
}
export const count = (n: number | null | undefined) => n == null ? '—' : n.toLocaleString('en-US')
export function priceLabel(service: Pick<PaidService, 'priceMin' | 'priceMax' | 'currency'>) {
  const { priceMin, priceMax, currency } = service
  if (priceMin == null || priceMax == null || !currency) return 'Price not readable'
  const decimal = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 20 })
  return `${decimal(priceMin)}${priceMin === priceMax ? '' : ` to ${decimal(priceMax)}`} ${currency}`
}
export function networkName(network: string) {
  return ({ 'eip155:56': 'BNB Chain', 'eip155:8453': 'Base', 'eip155:1': 'Ethereum', 'eip155:137': 'Polygon', 'eip155:42161': 'Arbitrum', 'eip155:10': 'Optimism', 'eip155:43114': 'Avalanche', 'eip155:84532': 'Base Sepolia', 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp': 'Solana' } as Record<string, string>)[network] ?? network
}
export function networkList(networks: string[]) {
  return [...networks.slice(0, 3).map(networkName), ...(networks.length > 3 ? [`+${networks.length - 3}`] : [])].join(' · ') || '—'
}
export function timeAgo(at?: string | null, now = Date.now()) {
  if (!at || !Number.isFinite(Date.parse(at))) return 'Not checked'
  const seconds = Math.max(0, Math.floor((now - Date.parse(at)) / 1000))
  if (seconds < 60) return 'just now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`
  return `${Math.floor(seconds / 86400)} d ago`
}
export const statusLabel = (status: Verification['status']) => ({ verified: '✓ Verified live', changed: 'Price changed', 'no-payment-asked': 'Answered without asking for payment', down: 'Did not answer', unchecked: 'Not checked' })[status]
const shellQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
export function curlText(url: string, method: string) {
  return `curl -i -X ${shellQuote(method)}${method.toUpperCase() === 'POST' ? " -H 'Content-Type: application/json' --data '{}'" : ''} --url ${shellQuote(url)}`
}
export function domainHref(domain: string) {
  try {
    const url = new URL(domain.includes('://') ? domain : `https://${domain}`)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch { return null }
}
export function endpointPath(url: string) {
  try { const parsed = new URL(url); return parsed.pathname + parsed.search } catch { return url }
}
