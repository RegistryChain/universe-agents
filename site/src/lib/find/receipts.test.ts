import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('@vercel/blob', () => ({ get: vi.fn(), put: vi.fn(), list: vi.fn() }))
import { get, list, put } from '@vercel/blob'
import { applyReceipts, dayPrefix, finishReceipt, receiptEvidence, reserveReceipt, summarize, type Receipt } from './receipts'
import { resource } from './fixtures'
import { safeId } from './store'
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token'); vi.mocked(list).mockResolvedValue({ blobs: [], hasMore: false } as never) })
it('stores hashes, never arguments, result text or caller address', async () => {
  const reserved = await reserveReceipt('bsc:1', 'price', { secret: 'private argument' }, 'mcp')
  const id = await finishReceipt(reserved, 'completed', 25, { content: [{ text: 'private result' }] })
  const stored = JSON.parse(vi.mocked(put).mock.calls[1][1] as string)
  expect(id).toMatch(/^[a-f0-9]{12}$/); expect(stored.argsHash).toHaveLength(64); expect(stored.resultHash).toHaveLength(64)
  expect(JSON.stringify(stored)).not.toContain('private'); expect(stored).toMatchObject({ via: 'mcp', outcome: 'completed' })
  expect(Object.keys(stored).sort()).toEqual(['v', 'id', 'resourceId', 'tool', 'outcome', 'ms', 'at', 'argsHash', 'resultHash', 'via'].sort())
})
it.each(['resource', 'site', 'incomplete'])('enforces %s quota before a receipt is reserved', async (kind) => {
  vi.mocked(list).mockResolvedValue({ hasMore: kind === 'incomplete', blobs: Array.from({ length: kind === 'site' ? 500 : kind === 'resource' ? 30 : 0 }, (_, i) => ({ pathname: `${dayPrefix(Date.now())}${kind === 'resource' ? safeId('bsc:1') : i}/${i}.json` })) } as never)
  await expect(reserveReceipt('bsc:1', 'price', {}, 'web')).rejects.toMatchObject({ status: 429 })
  expect(put).not.toHaveBeenCalled()
})
it('upgrades only completed tools and uses the newest receipt reference', () => {
  const base: Receipt = { v: 1, id: 'old', resourceId: 'bsc:1', tool: 'price', outcome: 'completed', ms: 10, at: new Date(Date.now() - 1000).toISOString(), argsHash: 'abc', via: 'web' }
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
