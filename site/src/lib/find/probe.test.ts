import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('./store', () => ({ readBlob: vi.fn(), writeBlob: vi.fn(), safeId: (id: string) => id }))
vi.mock('./mcpClient', async (original) => ({ ...await original<typeof import('./mcpClient')>(), listTools: vi.fn() }))
import { listTools } from './mcpClient'
import { applyProbe, historyAfter, probe, type Probe } from './probe'
import { readBlob, writeBlob } from './store'
import { resource } from './fixtures'
beforeEach(() => { vi.resetAllMocks(); vi.mocked(readBlob).mockResolvedValue(null); vi.mocked(listTools).mockResolvedValue([{ name: 'get_price', description: 'Latest price' }]) })
it('stores tools and successful counters without claiming a price', async () => {
  const p = await probe(resource())
  expect(p.last).toMatchObject({ status: 'live', checks: 1, answered: 1 })
  expect(p.last.price).toBeUndefined()
  expect(applyProbe(resource(), p).price).toEqual({ kind: 'unknown' })
  expect(applyProbe(resource({ price: { kind: 'x402' } }), p).price).toEqual({ kind: 'x402' })
  expect(applyProbe(resource(), p).skills).toContainEqual({ text: 'get price: Latest price', grade: 'probed', ref: 'mcp:get_price' })
  expect(writeBlob).toHaveBeenCalledWith('probes/bsc:1.json', p, true)
})
it('reuses a check younger than ten minutes, but not a changed endpoint', async () => {
  const p = await probe(resource()); vi.clearAllMocks(); vi.mocked(readBlob).mockResolvedValue(p)
  expect(await probe(resource())).toEqual(p); expect(listTools).not.toHaveBeenCalled()
  await probe(resource({ endpoints: { mcp: 'https://other.example/mcp' } })); expect(listTools).toHaveBeenCalledOnce()
})
it('keeps twenty newest checks and updates answered after failure', async () => {
  const old: Probe = { v: 1, endpoint: 'https://example.com/mcp', last: { status: 'live', checkedAt: new Date(Date.now() - 600001).toISOString() }, history: Array.from({ length: 20 }, (_, i) => ({ at: new Date(Date.now() - 1000000 + i).toISOString(), ok: true, ms: 50 })) }
  vi.mocked(listTools).mockRejectedValue(new Error('failed'))
  const p = await probe(resource(), old)
  expect(p.history).toHaveLength(20); expect(p.last).toMatchObject({ status: 'down', checks: 20, answered: 19 })
  expect(historyAfter(old, new Date().toISOString(), true, 1)[0]).toEqual(old.history[1])
})

it('never requests or stores a probe for a resource without a usable endpoint', async () => {
  expect(await probe(resource({ protocols: [], endpoints: {} }))).toMatchObject({ last: { status: 'unchecked' }, history: [] })
  expect(readBlob).not.toHaveBeenCalled(); expect(listTools).not.toHaveBeenCalled(); expect(writeBlob).not.toHaveBeenCalled()
})

it('ignores legacy free discovery prices and keeps payment evidence', () => {
  const p: Probe = { v: 1, endpoint: 'https://example.com/mcp', last: { status: 'live', price: { kind: 'free' } }, history: [] }
  expect(applyProbe(resource(), p).price).toEqual({ kind: 'unknown' })
  expect(applyProbe(resource({ price: { kind: 'x402' } }), p).price).toEqual({ kind: 'x402' })
  p.last = { status: 'asks-payment' }
  expect(applyProbe(resource(), p).price).toEqual({ kind: 'x402' })
  p.last.price = { kind: 'x402', amount: '0.2', asset: 'USDC' }
  expect(applyProbe(resource(), p).price).toEqual(p.last.price)
})
