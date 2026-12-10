import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('@vercel/blob', () => ({ get: vi.fn(), put: vi.fn(), list: vi.fn() }))
import { get, list, put } from '@vercel/blob'
import { applyReceipts, dayPrefix, finishReceipt, receiptEvidence, reserveReceipt, summarize, type Receipt } from './receipts'
import { resource } from './fixtures'
import { safeId } from './store'
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token'); vi.stubEnv('FIND_RECEIPT_PREFIX', ''); vi.mocked(list).mockResolvedValue({ blobs: [], hasMore: false } as never) })
it('isolates call quotas, writes and evidence when a deployment uses its own caller key', async () => {
  expect(dayPrefix(Date.UTC(2026, 11, 10))).toBe('calls/20261210/')
  vi.stubEnv('FIND_RECEIPT_PREFIX', 'calls-v2')
  const reserved = await reserveReceipt('bsc:1', 'price', {}, 'web')
  expect(reserved.path).toMatch(/^calls-v2\/\d{8}\//)
  expect(vi.mocked(put).mock.calls[0][0]).toBe(reserved.path)
  await receiptEvidence([resource()])
  expect(vi.mocked(list).mock.calls.every(([options]) => options?.prefix?.startsWith('calls-v2/'))).toBe(true)
  vi.stubEnv('FIND_RECEIPT_PREFIX', '../calls')
  await expect(reserveReceipt('bsc:1', 'price', {}, 'web')).rejects.toMatchObject({ status: 503 })
})
it('stores hashes, never arguments, result text or caller address', async () => {
  const reserved = await reserveReceipt('bsc:1', 'price', { secret: 'private argument' }, 'mcp')
  const id = await finishReceipt(reserved, 'completed', 25, { content: [{ text: 'private result' }] })
  const stored = JSON.parse(vi.mocked(put).mock.calls[1][1] as string)
  expect(id).toMatch(/^[a-f0-9]{12}$/); expect(stored.argsHash).toHaveLength(64); expect(stored.resultHash).toHaveLength(64)
  expect(JSON.stringify(stored)).not.toContain('private'); expect(stored).toMatchObject({ via: 'mcp', outcome: 'completed' })
  expect(Object.keys(stored).sort()).toEqual(['v', 'id', 'resourceId', 'tool', 'outcome', 'ms', 'at', 'argsHash', 'resultHash', 'via', 'caller', 'self', 'providerPrice', 'paid'].sort())
})
it.each(['resource', 'site', 'incomplete'])('enforces %s quota before a receipt is reserved', async (kind) => {
  vi.mocked(list).mockResolvedValue({ hasMore: kind === 'incomplete', blobs: Array.from({ length: kind === 'site' ? 500 : kind === 'resource' ? 30 : 0 }, (_, i) => ({ pathname: `${dayPrefix(Date.now())}${kind === 'resource' ? safeId('bsc:1') : i}/${i}.json` })) } as never)
  await expect(reserveReceipt('bsc:1', 'price', {}, 'web')).rejects.toMatchObject({ status: kind === 'incomplete' ? 503 : 429 })
  expect(put).not.toHaveBeenCalled()
})
it('upgrades only completed tools and uses the newest receipt reference', () => {
  const base: Receipt = { v: 1, id: 'old', resourceId: 'bsc:1', tool: 'price', outcome: 'completed', ms: 10, at: new Date(Date.now() - 1000).toISOString(), argsHash: 'abc', via: 'web', caller: '123456789abcdef0', self: false, providerPrice: null, paid: false }
  const receipts = [base, { ...base, id: 'new', at: new Date().toISOString() }, { ...base, tool: 'failed', outcome: 'failed' as const }]
  const r = applyReceipts(resource({ skills: [{ text: 'price', grade: 'probed', ref: 'mcp:price' }] }), receipts)
  expect(r.skills).toEqual([{ text: 'price', grade: 'proven', ref: 'new' }])
  expect(summarize(receipts)).toMatchObject({ completed: 2, failed: 1, byTool: { price: 2 } })
})
it('reads rolling thirty days, discards older or future receipts', async () => {
  const at = new Date(Date.now() - 31 * 86400000).toISOString()
  vi.mocked(list).mockResolvedValueOnce({ hasMore: false, blobs: [{ pathname: `${dayPrefix(Date.now())}${safeId('bsc:1')}/old.json` }] } as never)
  vi.mocked(get).mockResolvedValue({ statusCode: 200, stream: new Response(JSON.stringify({ v: 1, resourceId: 'bsc:1', at })).body } as never)
  expect(await receiptEvidence([resource()])).toEqual([]); expect(list).toHaveBeenCalledTimes(31)
})
it('puts a caller hash in the receipt and filename, and stores self and provider price', async () => {
  const identity = { caller: '123456789abcdef0', quotaHash: '123456789abcdef0', self: true }
  const reserved = await reserveReceipt('bsc:1', 'price', {}, 'web', identity)
  expect(reserved.path).toMatch(/-123456789abc\.json$/)
  await finishReceipt(reserved, 'asked-payment', 10, undefined, { kind: 'x402', amount: '5' })
  const saved = JSON.parse(vi.mocked(put).mock.calls[1][1] as string)
  expect(saved).toMatchObject({ caller: identity.caller, self: true, paid: false, providerPrice: { kind: 'x402', amount: '5' } })
  expect(JSON.stringify(vi.mocked(put).mock.calls)).not.toMatch(/0x[a-fA-F0-9]{40}/)
})
it('keeps wallet calls outside the anonymous pool and applies the wallet quota across resources', async () => {
  const tag = '123456789abc', identity = { caller: tag + 'def0', quotaHash: tag + 'def0', self: false }
  const anonymous = Array.from({ length: 500 }, (_, i) => ({ pathname: `${dayPrefix(Date.now())}other/${i}-12345678.json` }))
  vi.mocked(list).mockResolvedValue({ blobs: anonymous, hasMore: false } as never)
  await expect(reserveReceipt('bsc:1', 'price', {}, 'web', identity)).resolves.toMatchObject({ usage: { limit: 30, remaining: 29 } })
  const signed = Array.from({ length: 50 }, (_, i) => ({ pathname: `${dayPrefix(Date.now())}other/${i}-12345678-${tag}.json` }))
  vi.mocked(list).mockResolvedValue({ blobs: signed, hasMore: false } as never)
  await expect(reserveReceipt('bsc:1', 'price', {}, 'web', identity)).rejects.toMatchObject({ status: 429, usage: { limit: 50, remaining: 0 } })
  await expect(reserveReceipt('bsc:1', 'price', {}, 'web')).resolves.toBeDefined()
})
it('applies the shared per-resource cap to signed callers too', async () => {
  vi.mocked(list).mockResolvedValue({ blobs: Array.from({ length: 30 }, (_, i) => ({ pathname: `${dayPrefix(Date.now())}${safeId('bsc:1')}/${i}-12345678.json` })), hasMore: false } as never)
  await expect(reserveReceipt('bsc:1', 'price', {}, 'web', { caller: '123456789abcdef0', quotaHash: '123456789abcdef0', self: false })).rejects.toMatchObject({ status: 429, usage: { limit: 30, remaining: 0 } })
})
it('counts only distinct non-provider signed callers as proof, never anonymous or stale calls', () => {
  const base: Receipt = { v: 1, id: 'one', resourceId: 'bsc:1', tool: 'price', outcome: 'completed', ms: 1, at: new Date().toISOString(), argsHash: '', via: 'web', caller: null, self: false, paid: false, providerPrice: null }
  const r = resource({ skills: [{ text: 'price', grade: 'probed', ref: 'mcp:price' }] })
  const nonProof = [base, { ...base, caller: 'provider', self: true }, { ...base, caller: 'stale', at: new Date(Date.now() - 31 * 86400000).toISOString() }, { ...base, caller: 'failed', outcome: 'failed' as const }]
  expect(applyReceipts(r, nonProof).skills[0].grade).toBe('probed')
  const receipts = [...nonProof, { ...base, caller: 'other' }, { ...base, caller: 'other' }, { ...base, caller: 'second' }]
  expect(applyReceipts(r, receipts).skills[0].grade).toBe('proven')
  expect(summarize(receipts)).toMatchObject({ distinct: 2, anonymous: 1, provenByTool: { price: 2 }, signedCompleted: 3 })
})
it('paginates daily receipts so wallets do not inherit a site-wide listing cap', async () => {
  vi.mocked(list).mockResolvedValueOnce({ blobs: [], hasMore: true, cursor: 'next' } as never).mockResolvedValueOnce({ blobs: [], hasMore: false } as never)
  await reserveReceipt('bsc:1', 'price', {}, 'web')
  expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'next' }))
})

it('uses thirty-day completed calls for free pricing, including anonymous and self calls', () => {
  const now = Date.now(), day = 86400000
  const base: Receipt = { v: 1, id: 'price', resourceId: 'bsc:1', tool: 'price', outcome: 'completed', ms: 10, at: new Date(now).toISOString(), argsHash: 'abc', via: 'web', caller: null, self: false, providerPrice: null, paid: false }
  for (const patch of [{}, { caller: 'wallet', self: true }, { at: new Date(now - 30 * day).toISOString() }]) {
    const r = applyReceipts(resource(), [{ ...base, ...patch }], now)
    expect(r.price).toEqual({ kind: 'free' })
    expect(r.skills.some(s => s.grade === 'proven')).toBe(false)
  }
  for (const patch of [{ outcome: 'failed' as const }, { resourceId: 'bsc:2' }, { at: new Date(now - 30 * day - 1).toISOString() }, { at: new Date(now + 1).toISOString() }, { providerPrice: { kind: 'x402' as const } }]) {
    expect(applyReceipts(resource(), [{ ...base, ...patch }], now).price).toEqual({ kind: 'unknown' })
  }
  expect(applyReceipts(resource({ price: { kind: 'free' } }), [], now).price).toEqual({ kind: 'unknown' })
  expect(applyReceipts(resource({ price: { kind: 'x402' } }), [base], now).price).toEqual({ kind: 'x402' })
  const demand = { ...base, outcome: 'asked-payment' as const }
  expect(applyReceipts(resource(), [base, demand], now).price).toEqual({ kind: 'x402' })
  const price = { kind: 'x402' as const, amount: '0.2', asset: 'USDC' }
  expect(applyReceipts(resource(), [base, { ...demand, providerPrice: price }], now).price).toEqual(price)
})
