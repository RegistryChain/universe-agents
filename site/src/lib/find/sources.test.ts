import { expect, it, vi } from 'vitest'
vi.mock('@/lib/directory/results', () => ({ getAgentRecord: vi.fn(), getFindCandidates: vi.fn() }))
import { fromRecord, fromRegistry } from './sources'
const entry = (patch = {}, meta = {}) => ({ server: { name: 'io.example/weather', title: 'Weather', description: 'A forecast', remotes: [{ type: 'streamable-http', url: 'https://example.com/mcp' }], ...patch }, _meta: { 'io.modelcontextprotocol.registry/official': { status: 'active', isLatest: true, ...meta } } })
it('maps the official registry as a separate, unaccountable source', () => {
  expect(fromRegistry(entry())?.resource).toMatchObject({ id: 'mcp:io.example/weather', source: 'mcp-registry', skills: [{ text: 'Weather: A forecast', grade: 'claimed' }], accountability: { kyc: false, name: null, charter: false, ratedBy: null } })
})
it.each([
  entry({}, { status: 'deprecated' }), entry({}, { status: 'deleted' }), entry({}, { isLatest: false }), entry({ remotes: [] }), entry({ remotes: [{ type: 'streamable-http', url: 'https://example.com', headers: [{ name: 'Authorization', isRequired: true }] }] }), entry({ remotes: [{ type: 'streamable-http', url: 'http://example.com' }] }), entry({ remotes: [{ type: 'sse', url: 'https://example.com' }] }),
])('drops unusable registry entries', (raw) => expect(fromRegistry(raw)).toBeNull())
it('maps indexed declarations and uses distinct reviewers for attestation', () => {
  const r = fromRecord({ erc8004__agentId: '1', name: 'One', description: 'Weather', keywords: ['forecast'], erc8004__snapshot: { metadata: { services: [{ name: 'mCp', endpoint: 'https://example.com/mcp', mcpTools: ['get_weather'] }], x402support: true, openagent: { version: 1 } } }, erc8004__reputation: { ratings: { uniqueReviewers: 5 } } }).resource
  expect(r.protocols).toEqual(['mcp']); expect(r.price.kind).toBe('x402'); expect(r.accountability.charter).toBe(true); expect(r.skills[0].grade).toBe('attested'); expect(r.skills[2].text).toBe('get weather')
})
