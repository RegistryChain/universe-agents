'use client'

import { useCallback, useEffect, useState } from 'react'
import { erc20Abi, formatUnits, type Address } from 'viem'
import { BscScanLink } from '@/components/BscScan'
import { CopyText } from '@/components/CopyText'
import { client } from '@/lib/bsc/config'
import { LIMIT_TOKENS, readEnforcedAt, safeAbi, SAFE_BSC, SENTINEL, treasuryAddress, type EnforcedLimit, type EnforcedResult, type SafeCall } from '@/lib/bsc/safe'
import { errorText, limitText, percentSpent, same, symbols, type TreasuryProps } from './model'
import css from './treasury.module.css'

export type Snapshot = { state: EnforcedResult; balances: Record<string, string> | null; predecessor: Address | null; readAt: number }
export async function readSnapshot(safe: Address, agentWallet: string): Promise<Snapshot> {
  const state = await readEnforcedAt(safe, agentWallet)
  let balances: Snapshot['balances'] = null, predecessor: Address | null = null
  if (state.status === 'ok') {
    const results = await Promise.allSettled([
      Promise.all([client.getBalance({ address: safe }), client.readContract({ address: LIMIT_TOKENS.USDT, abi: erc20Abi, functionName: 'balanceOf', args: [safe] }), client.readContract({ address: LIMIT_TOKENS.USDC, abi: erc20Abi, functionName: 'balanceOf', args: [safe] })]),
      client.readContract({ address: safe, abi: safeAbi, functionName: 'getModulesPaginated', args: [SENTINEL, 100n] }),
    ])
    if (results[0].status === 'fulfilled') { const values = results[0].value; balances = Object.fromEntries(['BNB', 'USDT', 'USDC'].map((symbol, i) => [symbol, formatUnits(values[i], 18)])) }
    if (results[1].status === 'fulfilled') {
      const index = results[1].value[0].findIndex((module) => same(module, SAFE_BSC.allowanceModule))
      if (index >= 0) predecessor = index === 0 ? SENTINEL : results[1].value[0][index - 1]
    }
  }
  return { state, balances, predecessor, readAt: Math.floor(Date.now() / 1000) }
}
export function useTreasury({ owner, agentId, agentWallet }: TreasuryProps) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [error, setError] = useState('')
  const safe = treasuryAddress(owner as Address, BigInt(agentId))
  const refresh = useCallback(async () => {
    const next = await readSnapshot(safe, agentWallet)
    setSnapshot(next); setError(next.state.status === 'unavailable' ? 'Treasury state could not be read. Refresh before continuing.' : '')
    return next
  }, [safe, agentWallet])
  useEffect(() => {
    let active = true
    const load = () => readSnapshot(safe, agentWallet).then((next) => { if (active) { setSnapshot(next); setError(next.state.status === 'unavailable' ? 'Treasury state could not be read. Try refreshing.' : '') } }, (e) => { if (active) setError(errorText(e)) })
    setSnapshot(null); void load()
    const interval = setInterval(() => { if (document.visibilityState === 'visible') void load() }, 60_000)
    return () => { active = false; clearInterval(interval) }
  }, [safe, agentWallet])
  return { safe, snapshot, setSnapshot, refresh, error }
}
export function LimitBar({ limit, enabled = true }: { limit: EnforcedLimit; enabled?: boolean }) {
  return <div className={css.limit}><p>{limitText(limit, enabled)}</p><div className={css.bar} role="meter" aria-label={`${limit.token} spent this period`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentSpent(limit)}><span style={{ width: `${percentSpent(limit)}%` }} /></div></div>
}
export function AgenticCall({ call, from }: { call: SafeCall | null; from: string }) {
  if (!call) return null
  return <details className={css.calldata}><summary>With a Binance Agentic Wallet</summary><p>Needs Developer Mode. Check the sender, amount and decoded call in the preview before executing. Refresh this page after execution.</p><CopyText text={`baw contract-call preview --binanceChainId 56 --from ${from} --to ${call.to} --value ${(call.value ?? 0n).toString()} --inputData ${call.data} --json`} /><p>Then use the request ID from the preview:</p><CopyText text="baw contract-call execute --requestId <id> --json" /></details>
}
export function TrustBox({ accepted, onAccept }: { accepted: boolean; onAccept(value: boolean): void }) {
  return <div className={css.trust}><h3>Read before using the treasury</h3><p>Rules by <BscScanLink kind="address" value={SAFE_BSC.allowanceModule}>Safe&apos;s Allowance Module v0.1.0</BscScanLink> on BNB Chain: no admin, not upgradeable, audited by G0 Group in 2020; later fixes exist in v1.0.0, which is not on BNB Chain.</p><ul><li>The agent can send up to the limit to ANY address in each period.</li><li>Limits are per period, not per rolling day: spending just before and just after a reset can reach twice the amount.</li><li>There is no expiry: the key works until you revoke it.</li><li>The treasury&apos;s owners can change limits or move everything. Open Agent holds no keys and no funds.</li></ul><label className={css.check}><input type="checkbox" checked={accepted} onChange={(e) => onAccept(e.target.checked)} /> I have read this</label></div>
}
export function BalanceCards({ balances }: { balances: Snapshot['balances'] }) {
  return <div className={css.balances}>{symbols.map((symbol) => <div key={symbol}><span className="eyebrow">{symbol}</span><p>{balances?.[symbol] ?? 'Unavailable'}</p></div>)}</div>
}
