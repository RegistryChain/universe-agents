import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('./sources', () => ({ bscCandidates: vi.fn(), registryCandidates: vi.fn(), accountability: vi.fn(), resolveResource: vi.fn() }))
vi.mock('./probe', async original => ({ ...await original<typeof import('./probe')>(), storedProbe: vi.fn(), probe: vi.fn() }))
vi.mock('./receipts', () => ({ receiptEvidence: vi.fn(), applyReceipts: (r: unknown) => r, summarize: () => ({ completed: 0 }) }))
import { bscCandidates, registryCandidates } from './sources'
import { receiptEvidence } from './receipts'
import { probe, storedProbe } from './probe'
import { deduplicate, find } from './find'
import { resource } from './fixtures'
beforeEach(() => { vi.resetAllMocks(); vi.mocked(storedProbe).mockResolvedValue(null); vi.mocked(receiptEvidence).mockResolvedValue([]); vi.mocked(probe).mockRejectedValue(new Error('no storage')) })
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
