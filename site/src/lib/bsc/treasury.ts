import { erc20Abi, formatUnits, getAddress, isAddress, multicall3Abi, zeroAddress, type Address } from 'viem'
import { bsc } from 'viem/chains'

import { APEX } from '@/lib/bsc/apex'
import { client as bscClient, TOKENS, USDC, USDT, type Reader } from './config'

type Asset = 'BNB' | 'USDT' | 'USDC'
type Balance = { symbol: Asset; amount: string; exact: string }
export const TREASURY_SPENDERS = {
  escrow: APEX.commerce,
  permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
} as const
type Allowance = { token: 'USDT' | 'USDC'; spender: keyof typeof TREASURY_SPENDERS; amount: string; unlimited: boolean }
const approvals = [
  { address: USDT, spender: 'escrow' },
  { address: USDT, spender: 'permit2' },
  { address: USDC, spender: 'escrow' },
  { address: USDC, spender: 'permit2' },
] as const
export type TreasuryResult =
  | { status: 'ok'; wallet: Address; balances: Balance[]; allowances: Allowance[] }
  | { status: 'unavailable'; wallet: Address }
  | { status: 'no-wallet' }

// All three supported payment assets use 18 decimals on BNB Chain (config.ts and input.ts).
const DECIMALS = 18
const TTL_MS = 60_000
const TIMEOUT_MS = 5_000
const MAX_WALLETS = 256
type BalanceClient = Pick<Reader, 'multicall'>
type Entry = { until: number; pending: Promise<TreasuryResult> }
const caches = new WeakMap<BalanceClient, Map<Address, Entry>>()

function walletAddress(value: string): Address | null {
  return isAddress(value, { strict: false }) && value.toLowerCase() !== zeroAddress ? getAddress(value.toLowerCase()) : null
}

/** A separate agent wallet takes precedence; an unset (zero) wallet falls back to the public owner. */
export function treasuryWallet(agentWallet: string, owner: string): Address | null {
  return walletAddress(agentWallet) ?? walletAddress(owner)
}

/** Round with bigint arithmetic so large balances stay exact and dust never looks like a zero balance. */
export function formatTreasuryBalance(value: bigint, symbol: Asset): string {
  if (value < 0n) throw new RangeError('A balance cannot be negative')
  if (value === 0n) return '0'
  const places = symbol === 'BNB' ? 4 : 2
  const step = 10n ** BigInt(DECIMALS - places)
  if (value < step) return `< ${formatUnits(step, DECIMALS)}`
  const rounded = ((value + step / 2n) / step) * step
  const [whole, fraction] = formatUnits(rounded, DECIMALS).split('.')
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction ? `.${fraction}` : ''}`
}

async function readBalances(wallet: Address, client: BalanceClient): Promise<TreasuryResult> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const values = await Promise.race([
      client.multicall({
        allowFailure: false,
        batchSize: 0,
        contracts: [
          { address: bsc.contracts.multicall3.address, abi: multicall3Abi, functionName: 'getEthBalance', args: [wallet] },
          { address: USDT, abi: erc20Abi, functionName: 'balanceOf', args: [wallet] },
          { address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [wallet] },
          { address: USDT, abi: erc20Abi, functionName: 'allowance', args: [wallet, TREASURY_SPENDERS.escrow] },
          { address: USDT, abi: erc20Abi, functionName: 'allowance', args: [wallet, TREASURY_SPENDERS.permit2] },
          { address: USDC, abi: erc20Abi, functionName: 'allowance', args: [wallet, TREASURY_SPENDERS.escrow] },
          { address: USDC, abi: erc20Abi, functionName: 'allowance', args: [wallet, TREASURY_SPENDERS.permit2] },
        ],
      }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Balance read timed out')), TIMEOUT_MS) }),
    ])
    // A partial response is not a zero balance or allowance. Any failed read makes the whole result unavailable.
    if (values.length !== 7 || values.some((value) => typeof value !== 'bigint' || value < 0n)) return { status: 'unavailable', wallet }
    const symbols: Asset[] = ['BNB', TOKENS[USDT], TOKENS[USDC]]
    return {
      status: 'ok', wallet,
      balances: symbols.map((symbol, i) => ({ symbol, amount: formatTreasuryBalance(values[i] as bigint, symbol), exact: formatUnits(values[i] as bigint, DECIMALS) })),
      allowances: approvals.map(({ address, spender }, i) => ({ token: TOKENS[address], spender, amount: formatTreasuryBalance(values[i + 3] as bigint, TOKENS[address]), unlimited: (values[i + 3] as bigint) >= 2n ** 255n })),
    }
  } catch {
    return { status: 'unavailable', wallet }
  } finally {
    clearTimeout(timer)
  }
}

/** One read-only multicall, bounded in time, shared for a minute per wallet and client. */
export function readTreasury(value: string, client: BalanceClient = bscClient): Promise<TreasuryResult> {
  const wallet = walletAddress(value)
  if (!wallet) return Promise.resolve({ status: 'no-wallet' })
  let cache = caches.get(client)
  if (!cache) { cache = new Map(); caches.set(client, cache) }
  const existing = cache.get(wallet)
  if (existing && existing.until > Date.now()) return existing.pending
  cache.delete(wallet)
  if (cache.size >= MAX_WALLETS) cache.delete(cache.keys().next().value!)
  const entry = { until: Date.now() + TTL_MS, pending: readBalances(wallet, client) }
  cache.set(wallet, entry)
  return entry.pending
}
