import { encodeFunctionData, erc20Abi, type Address, type Hex } from 'viem'

import { universeNamesAbi } from '@/lib/bsc/abi'
import { USDC, USDT } from '@/lib/bsc/config'
import { bytes, parseAmount } from '@/lib/bsc/input'

/** 'BNB', or the USDT / USDC token address. */
export type Asset = 'BNB' | Address
export type Call = { what: 'Approval' | 'Payment'; to: Address; data: Hex; value: bigint }

/**
 * The transactions a payment to an Agent ID name (its handle) takes, in order. BNB is one `pay` carrying the amount. A token is `payToken`,
 * after an approve of exactly `amount` when the current allowance falls short (never more than the amount).
 */
export function payCalls(o: { contract: Address; handle: string; asset: Asset; amount: bigint; memo: string; allowance: bigint }): Call[] {
  if (o.asset === 'BNB') {
    return [{ what: 'Payment', to: o.contract, data: encodeFunctionData({ abi: universeNamesAbi, functionName: 'pay', args: [o.handle, o.memo] }), value: o.amount }]
  }
  const pay: Call = {
    what: 'Payment',
    to: o.contract,
    data: encodeFunctionData({ abi: universeNamesAbi, functionName: 'payToken', args: [o.asset, o.handle, o.amount, o.memo] }),
    value: 0n,
  }
  if (o.allowance >= o.amount) return [pay]
  return [{ what: 'Approval', to: o.asset, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [o.contract, o.amount] }), value: 0n }, pay]
}

export type Prefill = { asset: Asset; amount: string; memo: string }

const one = (v: unknown) => (typeof v === 'string' ? v : '')

/**
 * A payment request link's query (`?amount=0.5&token=USDT&memo=invoice%207`) as starting form values. An invalid value
 * is left out, never fixed up; the amount only comes with a valid token, so 5 USDT never shows up as 5 BNB.
 */
export function prefill(query: Record<string, unknown>): Prefill {
  const asset = ({ BNB: 'BNB', USDT, USDC } as Record<string, Asset>)[one(query.token).trim().toUpperCase()]
  const amount = one(query.amount).trim()
  let validAmount = Boolean(asset)
  try {
    parseAmount(amount)
  } catch {
    validAmount = false
  }
  const memo = one(query.memo)
  // Control and invisible format characters would make the memo signed differ from the memo shown.
  const validMemo = bytes(memo) <= 256 && !/[\p{Cc}\p{Cf}]/u.test(memo)
  return { asset: asset ?? 'BNB', amount: validAmount ? amount : '', memo: validMemo ? memo : '' }
}
