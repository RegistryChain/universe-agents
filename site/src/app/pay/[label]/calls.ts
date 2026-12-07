import { encodeFunctionData, erc20Abi, type Address, type Hex } from 'viem'

import { universeNamesAbi } from '@/lib/bsc/abi'

/** 'BNB', or the USDT / USDC token address. */
export type Asset = 'BNB' | Address
export type Call = { what: 'Approval' | 'Payment'; to: Address; data: Hex; value: bigint }

/**
 * The transactions a payment by name takes, in order. BNB is one `pay` carrying the amount. A token is `payToken`,
 * after an approve of exactly `amount` when the current allowance falls short (never more than the amount).
 */
export function payCalls(o: { contract: Address; label: string; asset: Asset; amount: bigint; memo: string; allowance: bigint }): Call[] {
  if (o.asset === 'BNB') {
    return [{ what: 'Payment', to: o.contract, data: encodeFunctionData({ abi: universeNamesAbi, functionName: 'pay', args: [o.label, o.memo] }), value: o.amount }]
  }
  const pay: Call = {
    what: 'Payment',
    to: o.contract,
    data: encodeFunctionData({ abi: universeNamesAbi, functionName: 'payToken', args: [o.asset, o.label, o.amount, o.memo] }),
    value: 0n,
  }
  if (o.allowance >= o.amount) return [pay]
  return [{ what: 'Approval', to: o.asset, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [o.contract, o.amount] }), value: 0n }, pay]
}
