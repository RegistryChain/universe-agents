import { erc20Abi, formatUnits, type Address } from 'viem'
import { client, USDC, USDT } from '@/lib/bsc/config'
import type { PayOption } from './types'
import { evm, object, text } from './shared'
export const SOLANA = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'
const aliases: Record<string, string> = { base: 'eip155:8453', bsc: 'eip155:56', 'bnb-chain': 'eip155:56', ethereum: 'eip155:1', polygon: 'eip155:137', arbitrum: 'eip155:42161', avalanche: 'eip155:43114', optimism: 'eip155:10', solana: SOLANA, 'base-sepolia': 'eip155:84532' }
export const networkId = (v: string) => aliases[v] ?? v
const networks: Record<string, string> = { 'eip155:8453': 'Base', 'eip155:56': 'BNB Chain', 'eip155:1': 'Ethereum', 'eip155:137': 'Polygon', 'eip155:42161': 'Arbitrum', 'eip155:43114': 'Avalanche', 'eip155:10': 'Optimism', 'eip155:84532': 'Base Sepolia', [SOLANA]: 'Solana' }
export const networkName = (v: string) => networks[v] ?? v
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
export async function payOptions(input: unknown): Promise<PayOption[]> {
  if (!Array.isArray(input)) return []
  return (await Promise.all(input.slice(0, 64).map(async raw => {
    const o = object(raw), network = networkId(text(o.network, 100)), asset = text(o.asset, 200), payTo = text(o.payTo, 200), scheme = text(o.scheme, 40), amountRaw = text(o.amount ?? o.maxAmountRequired, 100)
    if (!network || !asset || !payTo || !scheme || !/^\d{1,78}$/.test(amountRaw) || network.startsWith('eip155:') && (!evm(asset) || !evm(payTo))) return null
    const { symbol, decimals } = await tokenInfo(network, asset)
    return { network, networkName: networkName(network), asset, symbol, decimals, amountRaw: BigInt(amountRaw).toString(), amount: decimals === null ? null : formatUnits(BigInt(amountRaw), decimals), payTo, scheme }
  }))).filter((o): o is PayOption => o !== null)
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
