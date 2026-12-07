import { decodeFunctionData, erc20Abi, parseUnits } from 'viem'
import { describe, expect, it } from 'vitest'

import { universeNamesAbi } from '@/lib/bsc/abi'
import { USDC, USDT } from '@/lib/bsc/config'

import { payCalls, prefill } from './calls'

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

describe('prefill (payment request links)', () => {
  it.each([
    [{ amount: '0.5', token: 'BNB', memo: 'invoice 7' }, { asset: 'BNB', amount: '0.5', memo: 'invoice 7' }],
    [{ amount: ' 12.25 ', token: 'usdt' }, { asset: USDT, amount: '12.25', memo: '' }],
    [{ amount: '3', token: 'USDC', memo: 'café ✓' }, { asset: USDC, amount: '3', memo: 'café ✓' }],
    [{}, { asset: 'BNB', amount: '', memo: '' }],
    // An amount without a valid token is dropped, so it can never land on the wrong currency.
    [{ amount: '5' }, { asset: 'BNB', amount: '', memo: '' }],
    [{ amount: '5', token: 'DAI' }, { asset: 'BNB', amount: '', memo: '' }],
    [{ amount: '0', token: 'BNB' }, { asset: 'BNB', amount: '', memo: '' }],
    [{ amount: '1e18', token: 'BNB' }, { asset: 'BNB', amount: '', memo: '' }],
    [{ amount: '0.0000000000000000001', token: 'BNB' }, { asset: 'BNB', amount: '', memo: '' }],
    [{ amount: ['1', '2'], token: 'BNB' }, { asset: 'BNB', amount: '', memo: '' }],
    [{ token: 'USDT', memo: 'm'.repeat(257) }, { asset: USDT, amount: '', memo: '' }],
    [{ token: 'USDT', memo: 'é'.repeat(129) }, { asset: USDT, amount: '', memo: '' }],
    [{ token: 'USDT', memo: 'm'.repeat(256) }, { asset: USDT, amount: '', memo: 'm'.repeat(256) }],
    [{ token: 'BNB', memo: 'line\nbreak' }, { asset: 'BNB', amount: '', memo: '' }],
    [{ token: 'BNB', memo: 'abc\u202Edcba' }, { asset: 'BNB', amount: '', memo: '' }],
  ] as const)('%j', (query, expected) => {
    expect(prefill(query)).toEqual(expected)
  })
})
