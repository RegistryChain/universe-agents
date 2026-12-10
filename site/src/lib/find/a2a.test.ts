import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('./store', () => ({ readBlob: vi.fn().mockResolvedValue(null), writeBlob: vi.fn(), safeId: (id: string) => id }))
vi.mock('./safeFetch', async (original) => ({ ...await original<typeof import('./safeFetch')>(), safeFetch: vi.fn() }))
import { safeFetch } from './safeFetch'
import { probe } from './probe'
import { resource } from './fixtures'
beforeEach(() => vi.clearAllMocks())
it('falls back from a nested agent card to the origin and records probed skills', async () => {
  vi.mocked(safeFetch).mockResolvedValueOnce(new Response(null, { status: 404 })).mockResolvedValueOnce(Response.json({ name: 'Weather', skills: [{ id: 'forecast', name: 'Forecast', description: 'Weather tomorrow' }] }))
  const result = await probe(resource({ protocols: ['a2a'], endpoints: { a2a: 'https://example.com/service?query=1' } }))
  expect(result.last).toMatchObject({ status: 'live', skills: [{ text: 'Forecast: Weather tomorrow', grade: 'probed', ref: 'a2a:forecast' }] })
  expect(vi.mocked(safeFetch).mock.calls.map(([url]) => url)).toEqual(['https://example.com/service/.well-known/agent-card.json', 'https://example.com/.well-known/agent-card.json'])
})
it('uses an explicit agent.json URL and requires a name', async () => {
  vi.mocked(safeFetch).mockResolvedValueOnce(Response.json({ skills: [] }))
  const result = await probe(resource({ endpoints: { a2a: 'https://example.com/agent.json' } }))
  expect(result.last.status).toBe('down'); expect(safeFetch).toHaveBeenCalledTimes(1)
})
