import { decodeFunctionData, erc20Abi, parseUnits } from 'viem'
import { describe, expect, it } from 'vitest'

import { universeNamesAbi } from '@/lib/bsc/abi'
import { USDT } from '@/lib/bsc/config'

import { payCalls } from './calls'

const contract = '0x1111111111111111111111111111111111111111'
const amount = parseUnits('2.5', 18)
const base = { contract, label: 'luna-trader', amount, memo: 'invoice 7', allowance: 0n } as const

describe('payCalls', () => {
  it('BNB: one pay carrying the amount', () => {
    const [call, ...rest] = payCalls({ ...base, asset: 'BNB' })
    expect(rest).toEqual([])
    expect(call).toMatchObject({ what: 'Payment', to: contract, value: amount })
    expect(decodeFunctionData({ abi: universeNamesAbi, data: call!.data })).toEqual({ functionName: 'pay', args: ['luna-trader', 'invoice 7'] })
  })

  it('token without allowance: approve exactly the amount to the contract, then payToken', () => {
    const [approve, pay, ...rest] = payCalls({ ...base, asset: USDT })
    expect(rest).toEqual([])
    expect(approve).toMatchObject({ what: 'Approval', to: USDT, value: 0n })
    expect(decodeFunctionData({ abi: erc20Abi, data: approve!.data })).toEqual({ functionName: 'approve', args: [contract, amount] })
    expect(pay).toMatchObject({ what: 'Payment', to: contract, value: 0n })
    expect(decodeFunctionData({ abi: universeNamesAbi, data: pay!.data })).toEqual({
      functionName: 'payToken',
      args: [USDT, 'luna-trader', amount, 'invoice 7'],
    })
  })

  it('token with a short allowance still approves exactly the amount; enough allowance skips the approve', () => {
    expect(payCalls({ ...base, asset: USDT, allowance: amount - 1n }).map((c) => c.what)).toEqual(['Approval', 'Payment'])
    expect(payCalls({ ...base, asset: USDT, allowance: amount }).map((c) => c.what)).toEqual(['Payment'])
  })
})
