import { decodeFunctionData, parseEther, zeroAddress } from 'viem'
import { describe, expect, it } from 'vitest'

import { universeNamesAbi } from './abi'
import { identityRegistryAbi } from '@/lib/register'

import { calldata } from './calldata'
import { IDENTITY, USDC, USDT } from './config'
import { fakeDeps } from './fake'

const payee = '0x1111111111111111111111111111111111111111'
const named = '0x2222222222222222222222222222222222222222'
const reads = {
  resolve: ([handle]: readonly unknown[]) =>
    handle === 'luna' ? [payee, true, 0n, false] : handle === 'lost' ? [payee, false, 0n, false] : [zeroAddress, false, 0n, false],
}
const run = (q: Record<string, string>) => calldata(new URLSearchParams(q), fakeDeps({ reads }))
const decode = (data: `0x${string}`) => decodeFunctionData({ abi: universeNamesAbi, data })

describe('calldata', () => {
  it('claim: no arguments, no value, nothing read', async () => {
    const tx = await calldata(new URLSearchParams({ action: 'claim' }), fakeDeps())
    expect([tx.to, tx.value, tx.chainId, tx.data]).toEqual([fakeDeps().contract, '0', 56, '0x4e71d92d'])
  })

  it('checkIn: a plain send to the contract with empty data and a small refunded value', async () => {
    expect(await run({ action: 'checkIn' })).toMatchObject({ to: fakeDeps().contract, data: '0x', value: parseEther('0.00001').toString() })
    expect((await run({ action: 'checkIn', amount: '0.001' })).value).toBe(parseEther('0.001').toString())
  })

  it.each([
    [{ action: 'setText', key: 'url', value: 'https://example.com' }, 'setText', ['url', 'https://example.com']],
    [{ action: 'linkAgent', agentId: '42' }, 'linkAgent', [42n]],
    [{ action: 'unlinkAgent' }, 'unlinkAgent', undefined],
    [{ action: 'pay', handle: ' Luna.AI ', amount: '0.5', memo: 'thanks' }, 'pay', ['luna', 'thanks']],
    [{ action: 'payToken', token: USDT, handle: 'luna', amount: '12.25' }, 'payToken', [USDT, 'luna', parseEther('12.25'), '']],
    [{ action: 'payToken', token: USDC.toLowerCase(), handle: 'luna.ai', amount: '1' }, 'payToken', [USDC, 'luna', parseEther('1'), '']],
  ] as const)('%j round-trips', async (q, functionName, args) => {
    const tx = await run(q)
    expect(decode(tx.data)).toEqual({ functionName, args })
    expect(tx.value).toBe(functionName === 'pay' ? parseEther('0.5').toString() : '0')
  })

  it('payToken says to approve exactly the amount first', async () => {
    const tx = await run({ action: 'payToken', token: USDT, handle: 'luna', amount: '3' })
    expect(tx.summary).toContain('approve exactly 3 USDT')
  })

  const registration = (data: `0x${string}`) => {
    const { functionName, args } = decodeFunctionData({ abi: identityRegistryAbi, data })
    expect(functionName).toBe('register')
    const uri = args[0] as string
    expect(uri.startsWith('data:application/json;base64,')).toBe(true)
    return JSON.parse(Buffer.from(uri.split(',')[1]!, 'base64').toString('utf8'))
  }

  it('registerAgent: register(agentURI) on the IdentityRegistry, with only the services the form gives', async () => {
    const tx = await run({ action: 'registerAgent', holder: named, name: 'Luna Trader', description: 'Trades for me', url: 'https://luna.example' })
    expect([tx.to, tx.value, tx.chainId]).toEqual([IDENTITY, '0', 56])
    // The exact file the skill's decoder (approve-data.mjs checkRegistration) and register-agent.md step 4 accept.
    expect(registration(tx.data)).toEqual({
      type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
      name: 'Luna Trader',
      description: 'Trades for me',
      image: '',
      services: [{ name: 'web', endpoint: 'https://luna.example' }],
      registrations: [],
      supportedTrusts: [],
      active: true,
      x402support: false,
    })
    expect(tx.summary).toContain(named)
    const bare = await run({ action: 'registerAgent', holder: payee, name: 'Luna', description: '', image: 'https://luna.example/a.png' })
    expect(registration(bare.data)).toMatchObject({ name: 'Luna', image: 'https://luna.example/a.png', services: [] })
  })

  it.each([
    [{ action: 'mint' }, 400, /action must be one of/],
    [{ action: 'registerAgent', holder: 'luna', name: 'Luna' }, 400, /holder must be a 0x address/],
    [{ action: 'registerAgent', holder: named, name: ' !! ' }, 400, /Give the agent a name/],
    [{ action: 'registerAgent', holder: named, name: 'Luna', image: 'http://luna.example/a.png' }, 400, /Image must be an https/],
    [{ action: 'registerAgent', holder: named, name: 'Luna', description: 'd'.repeat(1025) }, 400, /description must be at most 1024 bytes/],
    [{ action: 'registerAgent', holder: named, name: 'Luna', url: `https://luna.example/${'p'.repeat(3000)}` }, 400, /too big/],
    [{ action: 'setText', key: '', value: 'x' }, 400, /key must be 1 to 64 bytes/],
    [{ action: 'setText', key: 'k', value: 'x'.repeat(1025) }, 400, /at most 1024 bytes/],
    [{ action: 'linkAgent', agentId: '-1' }, 400, /agentId must be a whole number/],
    [{ action: 'linkAgent', agentId: (2n ** 256n).toString() }, 400, /agentId must be a whole number/],
    [{ action: 'pay', handle: 'luna', amount: '0' }, 400, /amount must be/],
    [{ action: 'pay', handle: 'luna', amount: '1e18' }, 400, /amount must be/],
    [{ action: 'pay', handle: 'luna', amount: '1', memo: 'm'.repeat(257) }, 400, /memo/],
    [{ action: 'pay', handle: 'nobody', amount: '1' }, 404, /nobody\.ai has no claimed page/],
    [{ action: 'pay', handle: payee, amount: '1' }, 400, /must be an Agent ID name/],
    [{ action: 'pay', handle: 'luna-trader', amount: '1' }, 400, /must be an Agent ID name/],
    [{ action: 'pay', handle: 'lost', amount: '1' }, 409, /no longer holds an Agent ID/],
    [{ action: 'payToken', token: payee, handle: 'luna', amount: '1' }, 400, /token must be USDT/],
    [{ action: 'checkIn', amount: '0.02' }, 400, /at most 0\.01 BNB/],
    [{ action: 'release' }, 400, /action must be one of/],
  ] as const)('refuses %j', async (q, status, message) => {
    await expect(run(q)).rejects.toMatchObject({ status, message: expect.stringMatching(message) })
  })
})
