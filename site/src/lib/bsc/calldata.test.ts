import { decodeFunctionData, parseEther, zeroAddress } from 'viem'
import { describe, expect, it } from 'vitest'

import { universeNamesAbi } from './abi'
import { calldata } from './calldata'
import { USDC, USDT } from './config'
import { fakeDeps, vector } from './fake'
import { AI_REFUSAL } from './input'

const payee = '0x1111111111111111111111111111111111111111'
const reads = {
  holderOf: () => zeroAddress,
  balanceOf: () => 1n,
  resolve: ([label]: readonly unknown[]) =>
    label === 'luna-trader' ? [payee, true, 0n, false] : label === 'lost-agent' ? [payee, false, 0n, false] : [zeroAddress, false, 0n, false],
}
const run = (q: Record<string, string>) => calldata(new URLSearchParams(q), fakeDeps({ reads }))
const decode = (data: `0x${string}`) => decodeFunctionData({ abi: universeNamesAbi, data })

describe('calldata', () => {
  it('claim: fetches its own permit and encodes it', async () => {
    const tx = await run({ action: 'claim', label: vector.label, holder: vector.holder })
    expect([tx.to, tx.value, tx.chainId]).toEqual([fakeDeps().contract, '0', 56])
    expect(decode(tx.data)).toEqual({ functionName: 'claim', args: [vector.label, BigInt(vector.deadline), vector.signature] })
    expect(tx.summary).toContain(vector.holder)
  })

  it.each([
    [{ action: 'setText', key: 'url', value: 'https://example.com' }, 'setText', ['url', 'https://example.com']],
    [{ action: 'linkAgent', agentId: '42' }, 'linkAgent', [42n]],
    [{ action: 'unlinkAgent' }, 'unlinkAgent', undefined],
    [{ action: 'release' }, 'release', undefined],
    [{ action: 'pay', label: 'luna-trader.universe.eth', amount: '0.5', memo: 'thanks' }, 'pay', ['luna-trader', 'thanks']],
    [{ action: 'payToken', token: USDT, label: 'luna-trader', amount: '12.25' }, 'payToken', [USDT, 'luna-trader', parseEther('12.25'), '']],
    [{ action: 'payToken', token: USDC.toLowerCase(), label: 'luna-trader', amount: '1' }, 'payToken', [USDC, 'luna-trader', parseEther('1'), '']],
  ] as const)('%j round-trips', async (q, functionName, args) => {
    const tx = await run(q)
    expect(decode(tx.data)).toEqual({ functionName, args })
    expect(tx.value).toBe(functionName === 'pay' ? parseEther('0.5').toString() : '0')
  })

  it('payToken says to approve exactly the amount first', async () => {
    const tx = await run({ action: 'payToken', token: USDT, label: 'luna-trader', amount: '3' })
    expect(tx.summary).toContain('approve exactly 3 USDT')
  })

  it.each([
    [{ action: 'mint' }, 400, /action must be one of/],
    [{ action: 'pay', label: 'luna.ai', amount: '1' }, 400, new RegExp(AI_REFUSAL)],
    [{ action: 'setText', key: 'url', value: 'luna.ai' }, 400, new RegExp(AI_REFUSAL)],
    [{ action: 'setText', key: '', value: 'x' }, 400, /key must be 1 to 64 bytes/],
    [{ action: 'setText', key: 'k', value: 'x'.repeat(1025) }, 400, /at most 1024 bytes/],
    [{ action: 'linkAgent', agentId: '-1' }, 400, /agentId must be a whole number/],
    [{ action: 'linkAgent', agentId: (2n ** 256n).toString() }, 400, /agentId must be a whole number/],
    [{ action: 'pay', label: 'luna-trader', amount: '0' }, 400, /amount must be/],
    [{ action: 'pay', label: 'luna-trader', amount: '1e18' }, 400, /amount must be/],
    [{ action: 'pay', label: 'luna-trader', amount: '1', memo: 'm'.repeat(257) }, 400, /memo/],
    [{ action: 'pay', label: 'nobody-here', amount: '1' }, 404, /not claimed/],
    [{ action: 'pay', label: payee, amount: '1' }, 400, /never starts with 0x/],
    [{ action: 'pay', label: 'lost-agent', amount: '1' }, 409, /no longer holds an Agent ID/],
    [{ action: 'payToken', token: payee, label: 'luna-trader', amount: '1' }, 400, /token must be USDT/],
  ] as const)('refuses %j', async (q, status, message) => {
    await expect(run(q)).rejects.toMatchObject({ status, message: expect.stringMatching(message) })
  })
})
