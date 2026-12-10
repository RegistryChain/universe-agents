import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('./sources', () => ({ bscCandidates: vi.fn(), registryCandidates: vi.fn(), accountability: vi.fn(), resolveResource: vi.fn() }))
vi.mock('./probe', async original => ({ ...await original<typeof import('./probe')>(), storedProbe: vi.fn(), probe: vi.fn() }))
vi.mock('./receipts', async original => ({ ...await original<typeof import('./receipts')>(), receiptEvidence: vi.fn() }))
vi.mock('./summary', async original => ({ ...await original<typeof import('./summary')>(), readSummary: vi.fn() }))
vi.mock('./store', async original => ({ ...await original<typeof import('./store')>(), listDay: vi.fn() }))
import { readSummary, type ProbeSummary } from './summary'
import { listDay, safeId } from './store'
import { bscCandidates, registryCandidates } from './sources'
import { receiptEvidence } from './receipts'
import { probe, storedProbe } from './probe'
import { deduplicate, find } from './find'
import { resource } from './fixtures'
beforeEach(() => { vi.resetAllMocks(); vi.mocked(readSummary).mockResolvedValue(null); vi.mocked(listDay).mockResolvedValue([]); vi.mocked(storedProbe).mockResolvedValue(null); vi.mocked(receiptEvidence).mockResolvedValue([]); vi.mocked(probe).mockRejectedValue(new Error('no storage')) })
it('deduplicates MCP endpoints, keeping the Agent Corporation', () => {
  const a = { resource: resource(), wallets: [] }, b = { resource: resource({ source: 'mcp-registry', id: 'mcp:io.example/one', endpoints: { mcp: 'https://example.com/mcp/' } }), wallets: [] }
  expect(deduplicate([b, a])).toEqual([a])
})
it('one failed source is reported without failing the search', async () => {
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: [{ resource: resource(), wallets: [] }], found: 1 })
  vi.mocked(registryCandidates).mockRejectedValue(new Error('offline'))
  const result = await find({ task: 'price' })
  expect(result.ranked).toHaveLength(1); expect(result.sources.find((s) => s.id === 'mcp-registry')).toMatchObject({ found: 0, error: 'Official MCP Registry could not be reached.' })
})
it('probes only eight leading candidates even with a live-only filter', async () => {
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: Array.from({ length: 20 }, (_, i) => ({ resource: resource({ id: `bsc:${i}`, endpoints: { mcp: `https://example.com/${i}` } }), wallets: [] })), found: 20 })
  await find({ task: '', sources: ['bsc'], live: true }); expect(probe).toHaveBeenCalledTimes(8)
})
it('uses checks up to 24 hours old for live eligibility and refreshes only eight older than ten minutes', async () => {
  const candidates = Array.from({ length: 12 }, (_, i) => ({ resource: resource({ id: `bsc:${i}`, endpoints: { mcp: `https://example.com/${i}` } }), wallets: [] }))
  vi.mocked(bscCandidates).mockResolvedValue({ candidates, found: candidates.length })
  vi.mocked(storedProbe).mockImplementation(async r => ({ v: 1, endpoint: r.endpoints.mcp!, last: { status: 'live', checkedAt: new Date(Date.now() - (r.id === 'bsc:0' ? 1000 : r.id === 'bsc:11' ? 86_400_001 : 3_600_000)).toISOString() }, history: [] }))
  const result = await find({ task: 'price', sources: ['bsc'], live: true, limit: 20 })
  expect(result.ranked).toHaveLength(11)
  expect(result.rejected.map(r => r.resource.id)).toContain('bsc:11')
  expect(probe).toHaveBeenCalledTimes(8)
  expect(vi.mocked(probe).mock.calls.some(([r]) => r.id === 'bsc:0')).toBe(false)
})

const candidates = (n: number) => Array.from({ length: n }, (_, i) => ({ resource: resource({ id: `bsc:${i}`, endpoints: { mcp: `https://example.com/${i}` } }), wallets: [] }))
const summary = (patch: Partial<ProbeSummary> = {}): ProbeSummary => ({ v: 1, at: new Date().toISOString(), declared: 100, valid: 90, checked: 50, answered: 1, list: [{ id: 'bsc:79', status: 'live', latencyMs: 7, tools: [{ name: 'weather' }], checkedAt: new Date().toISOString() }], ...patch })
it('browses answers beyond the former sixty-record slice, adds unchecked fillers, and never probes with a fresh summary', async () => {
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: candidates(80), found: 80 })
  vi.mocked(readSummary).mockResolvedValue(summary())
  vi.mocked(storedProbe).mockImplementation(async r => r.id === 'bsc:79' ? { v: 1, endpoint: r.endpoints.mcp!, last: { status: 'live', latencyMs: 7, checkedAt: new Date().toISOString(), tools: [{ name: 'weather', inputSchema: {} }], skills: [{ text: 'Weather forecast', grade: 'probed' }] }, history: [] } : null)
  const result = await find({ task: '', limit: 2 })
  expect(result.ranked.map(r => r.resource.id)).toEqual(['bsc:79', 'bsc:0'])
  expect(result.ranked[0].resource).toMatchObject({ liveness: { status: 'live', latencyMs: 7 }, tools: [{ name: 'weather' }], skills: [{ text: 'token price', grade: 'claimed' }, { text: 'Weather forecast', grade: 'probed' }] })
  expect(result.ranked[0].resource.tools![0]).not.toHaveProperty('inputSchema')
  expect(result.pool).toEqual({ declared: 100, valid: 90, checked: 50, answered: 1, at: expect.any(String) })
  expect(probe).not.toHaveBeenCalled(); expect(registryCandidates).not.toHaveBeenCalled()
})
it('does not turn known failed checks into unchecked fillers or use expired summary answers', async () => {
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: candidates(80), found: 80 })
  vi.mocked(readSummary).mockResolvedValue(summary({ list: [{ ...summary().list[0], checkedAt: new Date(Date.now() - 86_400_000).toISOString() }] }))
  vi.mocked(listDay).mockResolvedValue(candidates(80).map(c => ({ pathname: `probes/${safeId(c.resource.id)}.json`, uploadedAt: new Date() })) as never)
  const result = await find({ task: '', sources: ['bsc'] })
  expect(result.ranked).toEqual([]); expect(probe).not.toHaveBeenCalled()
})
it.each([null, summary({ at: new Date(Date.now() - 86_400_001).toISOString() })])('falls back to a bounded browse when the summary is missing or stale', async stored => {
  vi.mocked(readSummary).mockResolvedValue(stored)
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: candidates(80), found: 80 })
  const result = await find({ task: '', sources: ['bsc'] })
  expect(result.pool).toEqual({ declared: 80, valid: 80, checked: 0, answered: 0, at: null })
  expect(probe).toHaveBeenCalledTimes(8); expect(storedProbe).toHaveBeenCalledTimes(60)
})
it('drops unusable browse endpoints and never probes them in a task search', async () => {
  vi.mocked(bscCandidates).mockImplementation(async () => ({ candidates: [{ resource: resource({ protocols: [], endpoints: {}, caveats: ['declared address is an unfilled template'] }), wallets: [] }], found: 1 }))
  const search = await find({ task: 'price', sources: ['bsc'] })
  expect(search.ranked[0].caveats).toContain('declared address is an unfilled template'); expect(search).not.toHaveProperty('pool')
  const browse = await find({ task: '', sources: ['bsc'] })
  expect(browse.pool).toMatchObject({ declared: 1, valid: 0 }); expect(browse.ranked).toEqual([]); expect(probe).not.toHaveBeenCalled()
})
it('keeps tools and latency from the summary when individual evidence is unavailable', async () => {
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: candidates(80), found: 80 })
  vi.mocked(readSummary).mockResolvedValue(summary())
  const result = await find({ task: '', sources: ['bsc'], limit: 1 })
  expect(result.ranked[0].resource).toMatchObject({ id: 'bsc:79', tools: [{ name: 'weather' }], liveness: { status: 'live', latencyMs: 7 }, price: { kind: 'unknown' } })
  expect(result.ranked[0].resource.skills).toContainEqual({ text: 'weather', grade: 'probed', ref: 'mcp:weather' })
  expect(result.ranked[0].caveats).toContain('stored probe details could not be read')
})

it('preserves full stored answer counts when the summary list is capped', async () => {
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: candidates(80), found: 80 })
  vi.mocked(readSummary).mockResolvedValue(summary({ declared: 3000, valid: 2900, checked: 2800, answered: 2500 }))
  expect((await find({ task: '', sources: ['bsc'] })).pool?.answered).toBe(2500)
})
it('uses existing browse ranking among answers before unchecked resources', async () => {
  const list = candidates(3)
  list[1].resource.accountability.kyc = true
  list[2].resource.skills = [{ text: 'A signed completed call', grade: 'proven' }]
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: list, found: 3 })
  vi.mocked(readSummary).mockResolvedValue(summary({ list: [0, 1].map(i => ({ ...summary().list[0], id: `bsc:${i}` })) }))
  const result = await find({ task: '', sources: ['bsc'], limit: 3 })
  expect(result.ranked.map(r => r.resource.id)).toEqual(['bsc:1', 'bsc:0', 'bsc:2'])
  expect(probe).not.toHaveBeenCalled()
})

it.each(['', 'price'])('diversifies before the result limit for task %j', async task => {
  const rows = candidates(5)
  rows[4].resource.endpoints = { mcp: 'https://independent.test/mcp' }
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: rows, found: 5 })
  vi.mocked(storedProbe).mockImplementation(async r => ({ v: 1, endpoint: r.endpoints.mcp!, last: { status: 'live', checkedAt: new Date().toISOString(), tools: [{ name: 'price' }] }, history: [] }))
  expect((await find({ task, sources: ['bsc'], limit: 3 })).ranked.map(r => r.resource.id)).toEqual(['bsc:0', 'bsc:1', 'bsc:4'])
})
it('requires a receipt for free browse eligibility even with legacy free probes', async () => {
  vi.mocked(bscCandidates).mockImplementation(async () => ({ candidates: candidates(3), found: 3 }))
  vi.mocked(storedProbe).mockImplementation(async r => ({ v: 1, endpoint: r.endpoints.mcp!, last: { status: 'live', checkedAt: new Date().toISOString(), price: { kind: 'free' } }, history: [] }))
  expect((await find({ task: '', sources: ['bsc'], free: true })).ranked).toEqual([])
  vi.mocked(receiptEvidence).mockResolvedValue([{ v: 1, id: 'receipt', resourceId: 'bsc:1', tool: 'price', outcome: 'completed', ms: 1, at: new Date().toISOString(), argsHash: '', via: 'web', caller: null, self: false, providerPrice: null, paid: false }])
  const result = await find({ task: '', sources: ['bsc'], free: true })
  expect(result.ranked.map(r => r.resource.id)).toEqual(['bsc:1'])
  expect(result.ranked[0].resource.price.kind).toBe('free')
})
