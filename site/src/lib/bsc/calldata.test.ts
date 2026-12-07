import { decodeFunctionData, parseEther, zeroAddress } from 'viem'
import { describe, expect, it } from 'vitest'

import { universeNamesAbi } from './abi'
import { identityRegistryAbi } from '@/lib/register'

import { calldata } from './calldata'
import { IDENTITY, USDC, USDT } from './config'
import { fakeDeps, vector } from './fake'
import { AI_REFUSAL } from './input'

const payee = '0x1111111111111111111111111111111111111111'
const named = '0x2222222222222222222222222222222222222222'
const reads = {
  labelOf: ([wallet]: readonly unknown[]) => (wallet === named ? 'luna-trader' : ''),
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

  const registration = (data: `0x${string}`) => {
    const { functionName, args } = decodeFunctionData({ abi: identityRegistryAbi, data })
    expect(functionName).toBe('register')
    const uri = args[0] as string
    expect(uri.startsWith('data:application/json;base64,')).toBe(true)
    return JSON.parse(Buffer.from(uri.split(',')[1]!, 'base64').toString('utf8'))
  }

  it('registerAgent: register(agentURI) on the IdentityRegistry, naming the holder\'s universe name as the ENS service', async () => {
    const tx = await run({ action: 'registerAgent', holder: named, name: 'Luna Trader', description: 'Trades for me', url: 'https://luna.example' })
    expect([tx.to, tx.value, tx.chainId]).toEqual([IDENTITY, '0', 56])
    // The exact file the skill's decoder (approve-data.mjs checkRegistration) and register-agent.md step 4 accept.
    expect(registration(tx.data)).toEqual({
      type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
      name: 'Luna Trader',
      description: 'Trades for me',
      image: '',
      services: [
        { name: 'web', endpoint: 'https://luna.example' },
        { name: 'ENS', endpoint: 'luna-trader.universe.eth' },
      ],
      registrations: [],
      supportedTrusts: [],
      active: true,
      x402support: false,
    })
    expect(tx.summary).toContain(named)
  })

  it('registerAgent: a holder without a universe name gets no ENS service', async () => {
    const tx = await run({ action: 'registerAgent', holder: payee, name: 'Luna', description: '', image: 'https://luna.example/a.png' })
    expect(registration(tx.data)).toMatchObject({ name: 'Luna', image: 'https://luna.example/a.png', services: [] })
  })

  it.each([
    [{ action: 'mint' }, 400, /action must be one of/],
    [{ action: 'registerAgent', holder: 'luna', name: 'Luna' }, 400, /holder must be a 0x address/],
    [{ action: 'registerAgent', holder: named, name: ' !! ' }, 400, /Give the agent a name/],
    [{ action: 'registerAgent', holder: named, name: 'Luna', image: 'http://luna.example/a.png' }, 400, /Image must be an https/],
    [{ action: 'registerAgent', holder: named, name: 'Luna', description: 'd'.repeat(1025) }, 400, /description must be at most 1024 bytes/],
    [{ action: 'registerAgent', holder: named, name: 'Luna', url: `https://luna.example/${'p'.repeat(3000)}` }, 400, /too big/],
    [{ action: 'registerAgent', holder: named, name: 'luna.ai' }, 400, new RegExp(AI_REFUSAL)],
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
