import { afterEach, expect, it, vi } from 'vitest'
const { collection, find, sort, limit, toArray } = vi.hoisted(() => ({ collection: vi.fn(), find: vi.fn(), sort: vi.fn(), limit: vi.fn(), toArray: vi.fn() }))
vi.mock('mongodb', () => ({ MongoClient: class { async connect() { return { db: () => ({ collection }) } } }, ObjectId: class {} }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('./chain', () => ({ recentOwnedOnChain: vi.fn() }))
import { getFindCandidates } from './results'
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })
it('shares the newest 20000 read for ten minutes and returns every declaration beyond sixty', async () => {
  vi.stubEnv('RESOLVER_MONGODB_URI', 'mongodb://test')
  const rows = Array.from({ length: 100 }, (_, i) => ({ _id: `id${i}`, erc8004__agentId: `${i}`, erc8004__snapshot: { metadata: { services: [{ name: i === 99 ? 'web' : 'MCP', endpoint: 'https://public.example/{id}' }] } } }))
  collection.mockReturnValue({ find }); find.mockReturnValue({ sort }); sort.mockReturnValue({ limit }); limit.mockReturnValue({ toArray }); toArray.mockResolvedValue(rows)
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1000)
  const result = await getFindCandidates('')
  expect(result.found).toBe(99); expect(result.records).toHaveLength(99); expect(result.records[98].erc8004__agentId).toBe('98'); expect(result.records[0]).not.toHaveProperty('_id')
  expect(limit).toHaveBeenCalledWith(20_000); expect(sort).toHaveBeenCalledWith({ _id: -1 })
  await getFindCandidates(''); expect(toArray).toHaveBeenCalledTimes(1)
  clock.mockReturnValue(601_000); await getFindCandidates(''); expect(toArray).toHaveBeenCalledTimes(2)
})
