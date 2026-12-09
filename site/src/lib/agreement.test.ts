import { describe, expect, it, vi } from 'vitest'
import { getAddress, verifyTypedData, zeroAddress, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

import { AgreementError, MAX_AGREEMENT_BYTES, orderFilename, orderHash, orderTypedData, parseOrderFile, readAgentControl, validateOrder, verifyOrder, type AgreementDeps, type WorkOrder, type WorkOrderFile } from './agreement'
import { IDENTITY } from './bsc/config'

const provider = '0x1111111111111111111111111111111111111111' as Address
const client = '0x2222222222222222222222222222222222222222' as Address
const stranger = '0x3333333333333333333333333333333333333333' as Address
const signature = '0x123456' as Hex
const order = (): WorkOrder => ({
  version: 1, chainId: 56, agentId: '42', provider, client,
  scope: 'Deliver a review of the public API and a written report.',
  price: { amount: '0.000000000000000001', token: 'BNB' },
  deadline: '2026-12-31', createdAt: '2026-12-09T12:00:00.000Z',
})
const file = (): WorkOrderFile => ({ order: order(), clientSignature: signature, providerSignature: signature })

function fake(owner: Address = provider, agentWallet: Address = zeroAddress) {
  const readContract = vi.fn<AgreementDeps['client']['readContract']>(async ({ functionName }) => functionName === 'ownerOf' ? owner : agentWallet)
  const verify = vi.fn<AgreementDeps['client']['verifyTypedData']>(async () => true)
  return { client: { readContract, verifyTypedData: verify } }
}

describe('work order validation', () => {
  it('accepts the supported document without changing signed content', () => {
    const value = order()
    expect(validateOrder(value)).toBe(value)
    expect(validateOrder({ ...value, deadline: '2026-12-09' }).deadline).toBe('2026-12-09')
    expect(validateOrder({ ...value, scope: 'مراجعة واجهة الوكيل وكتابة تقرير واضح عنها.' }).scope).toContain('مراجعة')
  })

  it.each([null, [], {}, { ...order(), extra: true }, { ...order(), price: { ...order().price, extra: true } }, { ...order(), price: null }, { ...order(), version: '1' }, { ...order(), version: 2 }, { ...order(), chainId: 1 }, { ...order(), chainId: '56' }])('rejects wrong shapes, unknown keys and unsupported versions: %j', (value) => {
    expect(() => validateOrder(value)).toThrow(AgreementError)
  })

  it.each(['', '-1', '+1', '1.0', ' 42', '42\n', '1e3', '１', '9'.repeat(79), (2n ** 256n).toString(), 42])('rejects unsafe agent ids: %j', (agentId) => {
    expect(() => validateOrder({ ...order(), agentId })).toThrow(/agent number/)
  })

  it('accepts the full uint256 range and leading digit zeroes', () => {
    expect(validateOrder({ ...order(), agentId: (2n ** 256n - 1n).toString() }).agentId).toHaveLength(78)
    expect(validateOrder({ ...order(), agentId: '0042' }).agentId).toBe('0042')
  })

  it.each(['client', 'provider'] as const)('checks the %s address', (field) => {
    for (const value of ['', '0x123', zeroAddress, 123, null, '0x' + 'g'.repeat(40)]) {
      expect(() => validateOrder({ ...order(), [field]: value })).toThrow(/wallet address/)
    }
  })

  it.each(['', 'short', ' '.repeat(20), 'a'.repeat(2001), 123, null])('rejects invalid scope length/type: %j', (scope) => {
    expect(() => validateOrder({ ...order(), scope })).toThrow(/20 to 2,000/)
  })

  it.each(['\n', '\r', '\t', '\u0000', '\u007f', '\u200b', '\u202e', '\u2066', '\uFEFF', '\u00ad', '\uFE0F', '\u034f', '\u2028', '\u2800', '\ud800'])('rejects controls or invisible characters: %j', (character) => {
    expect(() => validateOrder({ ...order(), scope: order().scope + character })).toThrow(/visible text/)
  })

  it.each(['0', '0.000', '-1', '+1', '.1', '1.', '01', '1e2', ' 1', '1\n', 'NaN', 'Infinity', '1,000', '1'.repeat(19), '0.' + '1'.repeat(19), 1, null])('rejects invalid amounts: %j', (amount) => {
    expect(() => validateOrder({ ...order(), price: { amount, token: 'BNB' } })).toThrow(/positive decimal/)
  })

  it.each(['BNB', 'USDT', 'USDC'] as const)('accepts %s and the largest supported decimal', (token) => {
    const amount = '999999999999999999.999999999999999999'
    expect(validateOrder({ ...order(), price: { amount, token } }).price).toEqual({ amount, token })
  })

  it.each(['ETH', 'bnb', '', 1, null, {}])('rejects unsupported tokens: %j', (token) => {
    expect(() => validateOrder({ ...order(), price: { amount: '1', token } })).toThrow(/Choose BNB/)
  })

  it.each(['2026-02-30', '2026-02-29', '2026-13-01', '2026-12-00', '0000-01-01', '2026-12-08', '2026-12-09T00:00:00Z', '2026-12-09\n', '26-12-09', null])('rejects invalid or pre-creation deadlines: %j', (deadline) => {
    expect(() => validateOrder({ ...order(), deadline })).toThrow(/deadline/)
  })

  it('accepts leap day and does not invalidate historical agreements after the deadline', () => {
    expect(validateOrder({ ...order(), createdAt: '2024-02-28T00:00:00.000Z', deadline: '2024-02-29' }).deadline).toBe('2024-02-29')
  })

  it.each(['2026-02-30T12:00:00.000Z', '2026-12-09T25:00:00.000Z', '2026-12-09T12:00:00.000', 'yesterday', null, 0])('rejects invalid creation timestamps: %j', (createdAt) => {
    expect(() => validateOrder({ ...order(), createdAt })).toThrow(/timestamp/)
  })

  it('reports individual field errors together', () => {
    try { validateOrder({ ...order(), scope: '', price: { amount: '0', token: 'BNB' }, deadline: '' }) }
    catch (error) { expect((error as AgreementError).fields).toHaveProperty('scope'); expect((error as AgreementError).fields).toHaveProperty('amount'); expect((error as AgreementError).fields).toHaveProperty('deadline'); return }
    throw new Error('Expected validation to reject the order')
  })
})

describe('work order files and typed data', () => {
  it('round trips signed and unsigned files', () => {
    expect(parseOrderFile(JSON.stringify(file()))).toEqual(file())
    expect(parseOrderFile(JSON.stringify({ order: order() }))).toEqual({ order: order() })
  })

  it.each(['not json', 'null', '[]', '{}', JSON.stringify({ ...file(), extra: 1 }), JSON.stringify({ ...file(), clientSignature: null }), JSON.stringify({ ...file(), providerSignature: '0x1' }), JSON.stringify({ ...file(), clientSignature: '0x' }), JSON.stringify({ ...file(), clientSignature: 1 }), JSON.stringify({ ...file(), providerSignature: '0xGG' })])('refuses bad files and signature types', (text) => {
    expect(() => parseOrderFile(text)).toThrow(AgreementError)
  })

  it('refuses prototype keys', () => {
    expect(() => parseOrderFile(JSON.stringify(file()).replace('{', '{"__proto__":{},'))).toThrow(/only the two/)
  })

  it('caps file byte size before JSON parsing, including multibyte characters', () => {
    expect(() => parseOrderFile(' '.repeat(MAX_AGREEMENT_BYTES + 1))).toThrow(/20 KB/)
    expect(() => parseOrderFile('é'.repeat(MAX_AGREEMENT_BYTES / 2 + 1))).toThrow(/20 KB/)
    const json = JSON.stringify(file())
    expect(parseOrderFile(json.padEnd(MAX_AGREEMENT_BYTES, ' '))).toEqual(file())
  })

  it('accepts variable-length smart-account signatures', () => {
    const smartSignature = `0x${'12'.repeat(1000)}`
    expect(parseOrderFile(JSON.stringify({ ...file(), providerSignature: smartSignature })).providerSignature).toBe(smartSignature)
  })

  it('includes all fields and both parties in a readable EIP-712 schema', () => {
    const typed = orderTypedData(order())
    expect(typed.domain).toEqual({ name: 'Open Agent work order', version: '1', chainId: 56 })
    expect(typed.domain).not.toHaveProperty('verifyingContract')
    expect(typed.types.WorkOrder.map((field) => field.name).sort()).toEqual(Object.keys(order()).sort())
    expect(typed.types.Price).toEqual([{ name: 'amount', type: 'string' }, { name: 'token', type: 'string' }])
    expect(orderFilename(order())).toBe(`work-order-42-${orderHash(order()).slice(2, 10)}.json`)
  })

  it('detects tampering with every editable signed field using a real local EOA signature', async () => {
    // Public fixture key, used only in memory. No chain or wallet connection.
    const account = privateKeyToAccount(`0x${'01'.repeat(32)}`)
    const original = { ...order(), client: account.address }
    const sig = await account.signTypedData(orderTypedData(original))
    expect(await verifyTypedData({ ...orderTypedData(original), address: account.address, signature: sig })).toBe(true)
    const mutations: WorkOrder[] = [
      { ...original, agentId: '43' }, { ...original, provider: stranger }, { ...original, client: stranger },
      { ...original, scope: original.scope + ' Extra work.' }, { ...original, price: { ...original.price, amount: '2' } },
      { ...original, price: { ...original.price, token: 'USDC' } }, { ...original, deadline: '2027-01-01' },
      { ...original, createdAt: '2026-12-10T12:00:00.000Z' },
    ]
    for (const changed of mutations) {
      expect(orderHash(changed)).not.toBe(orderHash(original))
      expect(await verifyTypedData({ ...orderTypedData(changed), address: changed.client, signature: sig })).toBe(false)
    }
  })
})

describe('verification through the public client', () => {
  it('checks each signature against the address named in the order and the BSC identity registry', async () => {
    const deps = fake()
    const result = await verifyOrder(file(), deps)
    expect(result).toMatchObject({ clientSignature: 'valid', providerSignature: 'valid', providerControlsAgent: true })
    expect(deps.client.verifyTypedData).toHaveBeenNthCalledWith(1, { ...orderTypedData(order()), address: client, signature })
    expect(deps.client.verifyTypedData).toHaveBeenNthCalledWith(2, { ...orderTypedData(order()), address: provider, signature })
    expect(deps.client.readContract).toHaveBeenCalledWith(expect.objectContaining({ address: IDENTITY, functionName: 'ownerOf', args: [42n] }))
    expect(deps.client.readContract).toHaveBeenCalledWith(expect.objectContaining({ address: IDENTITY, functionName: 'getAgentWallet', args: [42n] }))
  })

  it('also accepts the registered agent wallet as provider, case-insensitively', async () => {
    const wallet = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as Address
    const deps = fake(stranger, wallet)
    const value = { ...file(), order: { ...order(), provider: getAddress(wallet) } }
    expect((await verifyOrder(value, deps)).providerControlsAgent).toBe(true)
  })

  it('keeps valid signatures separate from a provider who no longer controls the agent', async () => {
    const result = await verifyOrder(file(), fake(stranger, zeroAddress))
    expect(result).toMatchObject({ clientSignature: 'valid', providerSignature: 'valid', providerControlsAgent: false })
    expect(result.reasons[2]).toContain('does not currently control')
  })

  it('reports missing signatures without calling signature verification', async () => {
    const deps = fake()
    expect(await verifyOrder({ order: order() }, deps)).toMatchObject({ clientSignature: 'missing', providerSignature: 'missing' })
    expect(deps.client.verifyTypedData).not.toHaveBeenCalled()
  })

  it('reports an invalid signature independently', async () => {
    const deps = fake()
    deps.client.verifyTypedData.mockResolvedValueOnce(false)
    expect(await verifyOrder(file(), deps)).toMatchObject({ clientSignature: 'invalid', providerSignature: 'valid' })
  })

  it('does not mistake an RPC error for a negative control or signature verdict', async () => {
    const deps = fake()
    deps.client.verifyTypedData.mockRejectedValue(new Error('offline'))
    deps.client.readContract.mockRejectedValue(new Error('offline'))
    const result = await verifyOrder(file(), deps)
    expect(result).toMatchObject({ clientSignature: 'unavailable', providerSignature: 'unavailable', providerControlsAgent: null })
    expect(result.reasons.join(' ')).toContain('could not be checked')
  })

  it('can establish control from one successful read, but cannot disprove it on a partial failure', async () => {
    const deps = fake()
    deps.client.readContract.mockImplementation(async ({ functionName }) => { if (functionName === 'getAgentWallet') throw new Error('offline'); return provider })
    expect((await verifyOrder(file(), deps)).providerControlsAgent).toBe(true)
    deps.client.readContract.mockImplementation(async ({ functionName }) => { if (functionName === 'getAgentWallet') throw new Error('offline'); return stranger })
    expect((await verifyOrder(file(), deps)).providerControlsAgent).toBeNull()
  })

  it('fails before network calls on malformed or oversized input', async () => {
    const deps = fake()
    await expect(verifyOrder({ ...file(), order: { ...order(), chainId: 1 } } as unknown as WorkOrderFile, deps)).rejects.toThrow(/BNB Chain/)
    await expect(verifyOrder({ ...file(), clientSignature: `0x${'ab'.repeat(MAX_AGREEMENT_BYTES)}` }, deps)).rejects.toThrow(/20 KB/)
    await expect(readAgentControl('-1', deps)).rejects.toThrow(/agent number/)
    expect(deps.client.readContract).not.toHaveBeenCalled()
    expect(deps.client.verifyTypedData).not.toHaveBeenCalled()
  })
})
