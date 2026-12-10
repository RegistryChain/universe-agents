import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('@vercel/blob', () => ({ list: vi.fn(), del: vi.fn() }))
vi.mock('./store', () => ({ storageToken: () => 'test', writeBlob: vi.fn() }))
import { after } from 'next/server'
import { list, del } from '@vercel/blob'
import { writeBlob } from './store'
import { logFind, pruneFinds } from './log'
import { rank, SCORE_VERSION } from './rank'
import { resource } from './fixtures'
import type { FindAnswer, FindRequest } from './types'
const result: FindAnswer = { task: '', sponsored: [], sources: [{ id: 'bsc', label: 'BNB', found: 1, ms: 100 }], probed: 1, ...rank([resource()], { task: '' }) }
beforeEach(() => { vi.clearAllMocks(); vi.mocked(writeBlob).mockResolvedValue(undefined); vi.mocked(list).mockResolvedValue({ blobs: [], hasMore: false } as never) })
const finish = async () => { const work = vi.mocked(after).mock.calls[0][0]; if (typeof work === 'function') await work() }
it('defers writes, logs only allowed fields and trims task to 120 characters', async () => {
  const query = { task: '   ' + 'x'.repeat(150), live: true, caller: 'private', ip: 'private', wallet: 'private' } as FindRequest
  logFind(query, result, 'web', false, Date.parse('2030-01-01T12:00:00Z'))
  expect(writeBlob).not.toHaveBeenCalled()
  await finish()
  const [path, record] = vi.mocked(writeBlob).mock.calls[0]
  expect(path).toMatch(/^finds\/20300101\/\d+-[a-f0-9]{8}\.json$/)
  expect(record).toEqual({ v: 1, at: '2030-01-01T12:00:00.000Z', via: 'web', scoreVersion: SCORE_VERSION, task: 'x'.repeat(117), filters: { protocol: undefined, live: true, free: undefined, kyc: undefined, corp: undefined, sources: undefined, limit: undefined }, sources: [{ id: 'bsc', found: 1 }], results: [{ id: 'bsc:1', rank: 1, score: result.ranked[0].score }], rejected: 0 })
  expect(JSON.stringify(record)).not.toMatch(/caller|wallet|private|latency|accountability/)
})
it('a failing write is ignored after the answer has been returned', async () => {
  vi.mocked(writeBlob).mockRejectedValue(new Error('offline'))
  expect(logFind({ task: 'price' }, result, 'mcp')).toBeUndefined()
  expect(writeBlob).not.toHaveBeenCalled()
  await expect(finish()).resolves.toBeUndefined()
})
it('logs direct browse each time and automatic browse at most once a minute', () => {
  const now = Date.parse('2031-01-01T00:00:00Z')
  logFind({ task: '' }, result, 'web', true, now)
  logFind({ task: '' }, result, 'web', true, now + 59_999)
  logFind({ task: '' }, result, 'web', true, now + 60_000)
  logFind({ task: '' }, result, 'web', false, now + 60_001)
  logFind({ task: '' }, result, 'mcp', false, now + 60_001)
  expect(after).toHaveBeenCalledTimes(4)
})
it('prunes only day folders older than 30 days, once per instance per UTC day, bounded to 300', async () => {
  vi.mocked(list).mockResolvedValue({ blobs: ['finds/20291201/old.json', 'finds/20300102/keep.json', 'finds/20300201/new.json', 'calls/20291201/keep.json'].map(pathname => ({ pathname })), hasMore: true } as never)
  const now = Date.parse('2030-02-01T00:00:00Z')
  await pruneFinds(now); await pruneFinds(now + 1000)
  expect(list).toHaveBeenCalledOnce()
  expect(list).toHaveBeenCalledWith({ prefix: 'finds/', limit: 300, token: 'test' })
  expect(del).toHaveBeenCalledWith(['finds/20291201/old.json'], { token: 'test' })
})
