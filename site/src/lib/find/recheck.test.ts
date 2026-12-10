import { afterEach, beforeEach, expect, it, vi } from 'vitest'
vi.mock('./sources', () => ({ bscCandidates: vi.fn() }))
vi.mock('./probe', async original => ({ ...await original<typeof import('./probe')>(), probe: vi.fn(), storedProbe: vi.fn() }))
vi.mock('./store', async original => ({ ...await original<typeof import('./store')>(), listDay: vi.fn(), writeBlob: vi.fn() }))
import { bscCandidates } from './sources'
import { probe, storedProbe, type Probe } from './probe'
import { listDay, writeBlob } from './store'
import { oldestFirst, probeBatch, probePath, recheck } from './recheck'
import { answeredList, DAY, SUMMARY_PATH, type ProbeSummary } from './summary'
import { resource } from './fixtures'
import type { Resource } from './types'
const now = Date.parse('2026-12-10T12:00:00Z')
const rows = (n: number, host = (i: number) => `h${i}.example`) => Array.from({ length: n }, (_, i) => resource({ id: `bsc:${i}`, endpoints: { mcp: `https://${host(i)}/${i}` } }))
const checked = (r: Resource, status: Probe['last']['status'] = 'live', at = now): Probe => ({ v: 1, endpoint: r.endpoints.mcp ?? r.endpoints.a2a!, last: { status, latencyMs: 17, tools: [{ name: 'weather', inputSchema: {} }], checkedAt: new Date(at).toISOString() }, history: [] })
beforeEach(() => {
  vi.resetAllMocks(); vi.spyOn(Date, 'now').mockReturnValue(now)
  vi.mocked(writeBlob).mockResolvedValue(undefined); vi.mocked(listDay).mockResolvedValue([]); vi.mocked(storedProbe).mockResolvedValue(null)
  vi.mocked(probe).mockImplementation(async r => checked(r))
})
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })
it('selects missing then oldest uploaded probe, ignoring the summary and other ids', () => {
  const r = rows(4)
  const blobs = [{ pathname: SUMMARY_PATH, uploadedAt: new Date(0) }, { pathname: probePath(r[0]), uploadedAt: new Date(now - 1000) }, { pathname: probePath(r[1]), uploadedAt: new Date(now - DAY) }, { pathname: probePath(r[3]), uploadedAt: new Date(now) }]
  expect(oldestFirst(r, blobs).map(r => r.id)).toEqual(['bsc:2', 'bsc:1', 'bsc:0', 'bsc:3'])
  expect(storedProbe).not.toHaveBeenCalled()
})
it('bounds the run to 1500 probes', async () => {
  expect((await probeBatch(rows(1600), now + 1)).size).toBe(1500)
  expect(probe).toHaveBeenCalledTimes(1500)
})
it('runs at most sixteen probes and two per host, using capacity across hosts', async () => {
  let active = 0, peak = 0
  const hosts = new Map<string, number>(), peaks = new Map<string, number>()
  vi.mocked(probe).mockImplementation(async r => {
    const host = new URL(r.endpoints.mcp!).hostname
    active++; peak = Math.max(peak, active)
    hosts.set(host, (hosts.get(host) ?? 0) + 1); peaks.set(host, Math.max(peaks.get(host) ?? 0, hosts.get(host)!))
    await new Promise(resolve => setTimeout(resolve, 1))
    active--; hosts.set(host, hosts.get(host)! - 1)
    return checked(r)
  })
  await probeBatch(rows(80, i => `h${Math.floor(i / 8)}.example`), now + 1)
  expect(peak).toBe(16); expect([...peaks.values()]).toEqual(Array(10).fill(2))
})
it('stops a host after five failures without writing skipped addresses and continues other hosts', async () => {
  vi.mocked(probe).mockImplementation(async r => checked(r, r.endpoints.mcp!.includes('bad.example') ? 'down' : 'live'))
  const results = await probeBatch(rows(30, i => i < 20 ? 'bad.example' : 'good.example'), now + 1)
  expect([...results.values()].filter(p => p.last.status === 'down')).toHaveLength(5)
  expect([...results.values()].filter(p => p.last.status === 'live')).toHaveLength(10)
  expect(probe).toHaveBeenCalledTimes(15)
  expect(writeBlob).not.toHaveBeenCalled()
})
it.each(['live', 'needs-key', 'asks-payment'] as const)('an answer (%s) breaks the host failure streak', async status => {
  let n = 0
  vi.mocked(probe).mockImplementation(async r => checked(r, ++n % 4 === 0 ? status : 'down'))
  expect((await probeBatch(rows(30, () => 'one.example'), now + 1)).size).toBe(30)
})
it('starts no probes once the time budget is low, and drains work already in flight', async () => {
  expect((await probeBatch(rows(20), now)).size).toBe(0)
  vi.mocked(probe).mockImplementation(async r => { vi.mocked(Date.now).mockReturnValue(now + 1000); return checked(r) })
  expect((await probeBatch(rows(20), now + 1)).size).toBe(1)
})
it('writes the summary with usable pool counts, actual checks, recent answers and no tool schemas', async () => {
  const r = rows(4)
  r[3].endpoints = {}; r[3].protocols = []
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: r.map(resource => ({ resource, wallets: [] })), found: 4 })
  vi.mocked(probe).mockImplementation(async r => checked(r, r.id === 'bsc:1' ? 'down' : 'live'))
  const result = await recheck()
  expect(result).toEqual({ at: new Date(now).toISOString(), declared: 4, valid: 3, checked: 3, answered: 2, probed: 3 })
  expect(writeBlob).toHaveBeenCalledWith(SUMMARY_PATH, { v: 1, at: new Date(now).toISOString(), declared: 4, valid: 3, checked: 3, answered: 2, list: [0, 2].map(i => ({ id: `bsc:${i}`, status: 'live', latencyMs: 17, tools: [{ name: 'weather' }], checkedAt: new Date(now).toISOString() })) }, true)
  expect(probe).toHaveBeenCalledTimes(3); expect(storedProbe).not.toHaveBeenCalled()
})
it('keeps existing recent answers outside the run, counts listed checks, and caps the summary at 2000 newest answers', async () => {
  const r = rows(2010)
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: r.map(resource => ({ resource, wallets: [] })), found: r.length })
  vi.mocked(listDay).mockResolvedValue(r.map(r => ({ pathname: probePath(r), uploadedAt: new Date(now - 1000) })) as never)
  vi.mocked(storedProbe).mockImplementation(async r => checked(r, 'live', now - Number(r.id.slice(4)) - 1))
  const result = await recheck()
  const summary = vi.mocked(writeBlob).mock.calls[0][1] as ProbeSummary
  expect(result).toMatchObject({ checked: 2010, answered: 2010, probed: 1500 })
  expect(summary.list).toHaveLength(2000)
  expect(summary.list[0].checkedAt).toBe(new Date(now).toISOString())
  expect(summary.list.every(p => !p.tools[0]?.inputSchema)).toBe(true)
})
it('expires answers at 24 hours and rejects future timestamps', () => {
  const entries = [now - DAY, now - DAY + 1, now + 1, now, now - 1000].map((at, i) => ({ id: `bsc:${i}`, status: 'live' as const, checkedAt: new Date(at).toISOString(), tools: [] }))
  expect(answeredList(entries, now).map(p => p.id)).toEqual(['bsc:3', 'bsc:4', 'bsc:1'])
})
it('does not publish partial counts when stored evidence cannot be read', async () => {
  const r = rows(1)
  vi.mocked(bscCandidates).mockResolvedValue({ candidates: r.map(resource => ({ resource, wallets: [] })), found: 1 })
  vi.mocked(listDay).mockResolvedValue([{ pathname: probePath(r[0]), uploadedAt: new Date(now) }] as never)
  vi.mocked(storedProbe).mockRejectedValue(new Error('storage unavailable'))
  await expect(recheck()).rejects.toThrow('storage unavailable'); expect(writeBlob).not.toHaveBeenCalled()
})

it('passes already loaded probes through so their history is reused without a second read', async () => {
  const r = rows(1)[0], p = checked(r, 'live', now - 1000)
  await probeBatch([r], now + 1, new Map([[r.id, p]]))
  expect(probe).toHaveBeenCalledWith(r, p)
})
