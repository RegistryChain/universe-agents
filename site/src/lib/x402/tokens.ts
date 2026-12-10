import { erc20Abi, formatUnits, type Address } from 'viem'
import { client, USDC, USDT } from '@/lib/bsc/config'
import type { PayOption } from './types'
import { evm, object, text } from './shared'
import { networkId, networkName, SOLANA } from './networks'
export { networkId, networkName, SOLANA } from './networks'
// Circle addresses and six-decimal ERC-20/Solana units checked 2026-12-10; sources in MARKETPLACE2.md.
const usdc: Record<string, string> = {
  'eip155:8453': '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  'eip155:1': '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  'eip155:42161': '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
  'eip155:43114': '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
  'eip155:137': '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
  'eip155:10': '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85',
  [SOLANA]: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
}
const equalAsset = (network: string, a: string, b: string) => network.startsWith('eip155:') ? a.toLowerCase() === b.toLowerCase() : a === b
export function dollarAsset(network: string, asset: string): boolean {
  return network === 'eip155:56' ? [USDC, USDT].some(a => equalAsset(network, a, asset)) : !!usdc[network] && equalAsset(network, usdc[network], asset)
}
type Token = { symbol: string | null; decimals: number | null }
const unknown: Token = { symbol: null, decimals: null }
const cache = new Map<string, { until: number; value: Promise<Token> }>()
export async function tokenInfo(network: string, asset: string): Promise<Token> {
  if (network !== 'eip155:56') return dollarAsset(network, asset) ? { symbol: 'USDC', decimals: 6 } : unknown
  if (!evm(asset)) return unknown
  const key = asset.toLowerCase(), old = cache.get(key)
  if (old && old.until > Date.now()) return old.value
  if (cache.size >= 2000) cache.delete(cache.keys().next().value!)
  const value = Promise.all([
    client.readContract({ address: asset as Address, abi: erc20Abi, functionName: 'symbol' }),
    client.readContract({ address: asset as Address, abi: erc20Abi, functionName: 'decimals' }),
  ]).then(([symbol, decimals]): Token => typeof symbol === 'string' && symbol.length <= 32 && Number.isInteger(decimals) && decimals >= 0 && decimals <= 36 ? { symbol, decimals } : unknown).catch(() => { cache.delete(key); return unknown })
  cache.set(key, { until: Date.now() + 86_400_000, value }); return value
}
function stableValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableValue).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => `${JSON.stringify(k)}:${stableValue(v)}`).join(',')}}`
  return JSON.stringify(value) ?? ''
}
export async function payOptions(input: unknown): Promise<PayOption[]> {
  if (!Array.isArray(input)) return []
  const rows = await Promise.all(input.slice(0, 64).map(async raw => {
    const o = object(raw), network = networkId(text(o.network, 100)), asset = text(o.asset, 200), payTo = text(o.payTo, 200), scheme = text(o.scheme, 40), amountRaw = text(o.amount ?? o.maxAmountRequired, 100)
    if (!network || !asset || !payTo || !scheme || !/^\d{1,78}$/.test(amountRaw) || network.startsWith('eip155:') && (!evm(asset) || !evm(payTo))) return null
    const { symbol, decimals } = await tokenInfo(network, asset)
    const option: PayOption = { network, networkName: networkName(network), asset, symbol, decimals, amountRaw: BigInt(amountRaw).toString(), amount: decimals === null ? null : formatUnits(BigInt(amountRaw), decimals), payTo, scheme }
    const extra = Object.fromEntries(Object.entries(object(o.extra)).filter(([key]) => !['acceptId', 'x402PaymentConfigId', 'breakdown', 'totalUsd'].includes(key)))
    const transfer = text(extra.assetTransferMethod, 60)
    const note = [scheme !== 'exact' ? `Scheme: ${scheme}` : '', transfer ? `Transfer: ${{'permit2-exact':'Permit2', eip3009:'EIP-3009'}[transfer] ?? transfer}` : '', extra.name === 'GatewayWalletBatched' ? 'Gateway wallet' : ''].filter(Boolean).join(' · ')
    if (note) option.note = note
    const canonical = (v: string) => network.startsWith('eip155:') ? v.toLowerCase() : v
    const key = JSON.stringify([network, canonical(asset), canonical(payTo), option.amountRaw, scheme])
    return { option, key, note, setup: { ...extra, maxTimeoutSeconds: o.maxTimeoutSeconds } }
  }))
  const unique = [...new Map(rows.filter(r => r !== null).map(r => [r.key + stableValue(r.setup), r])).values()]
  for (const row of unique) {
    const peers = unique.filter(r => r !== row && r.key === row.key && r.note === row.note)
    if (!peers.length) continue
    const fields = Object.keys(row.setup).filter(k => peers.some(p => stableValue(p.setup[k as keyof typeof p.setup]) !== stableValue(row.setup[k as keyof typeof row.setup])))
    const labels: Record<string,string> = { name: 'Signing name', version: 'Signing version', maxTimeoutSeconds: 'Payment window in seconds', spenderAddress: 'Spender', signerAddress: 'Signer', verifyingContract: 'Signing contract', feePayer: 'Fee payer' }
    row.option.note = [row.option.note, ...fields.map(k => `${labels[k] ?? k}: ${text(stableValue(row.setup[k as keyof typeof row.setup]).replace(/^"|"$/g, ''), 80)}`)].filter(Boolean).join(' · ')
  }
  return unique.map(r => r.option)
}
export function optionPrice(o: PayOption): number | null {
  // shortcut: every dollar stablecoin counts as 1.00; use a price feed if non-dollar tokens become common.
  if (o.scheme !== 'exact' || !dollarAsset(o.network, o.asset) || o.amount === null || o.decimals === null) return null
  const n = Number(o.amount); return Number.isFinite(n) && n <= Number.MAX_SAFE_INTEGER ? n : null
}
export function endpointPrice(options: PayOption[]): number | null {
  const prices = options.map(optionPrice).filter((p): p is number => p !== null)
  return prices.length ? Math.min(...prices) : null
}
