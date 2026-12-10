import { afterEach, beforeEach, expect, it, vi } from 'vitest'
vi.mock('@vercel/blob', () => ({ get: vi.fn(), list: vi.fn(), put: vi.fn() }))
import { get } from '@vercel/blob'
import { readBlob } from './store'
import { readSummary, SUMMARY_PATH } from './summary'
beforeEach(() => { vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test'); vi.clearAllMocks() })
afterEach(() => vi.unstubAllEnvs())
it('keeps the normal read cap and permits a larger bounded summary', async () => {
  const value = { v: 1, list: [{ id: 'bsc:1', tools: [{ name: 'x'.repeat(524288) }] }] }
  vi.mocked(get).mockImplementation(async () => ({ statusCode: 200, stream: new Response(JSON.stringify(value)).body }) as never)
  await expect(readBlob('probes/one.json')).rejects.toThrow('too large')
  await expect(readSummary()).resolves.toEqual(value)
  expect(get).toHaveBeenLastCalledWith(SUMMARY_PATH, { access: 'private', token: 'test', useCache: false })
  await expect(readBlob(SUMMARY_PATH, 100)).rejects.toThrow('too large')
})
