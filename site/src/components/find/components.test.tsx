import { renderToStaticMarkup as render } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CallAnswer, Resource, ResourceAnswer, Scored } from '@/lib/find/types'
import { AgentTools, AgentToolsContent } from './AgentTools'
import { CallForm, CallPanel, CallResult } from './CallPanel'
import { FindFilters, FindResults, RejectedList, ResultCard } from './Results'
import { parseFindState } from './helpers'
import { useRemote } from './useRemote'

vi.mock('@/wallet', () => ({ useWallet: () => ({ address: null, provider: null }) }))
vi.mock('./useRemote', () => ({ useRemote: vi.fn(), readResponse: vi.fn() }))
const resource: Resource = {
  id: 'bsc:42', source: 'bsc', agentId: '42', name: 'Research Agent', description: 'Find public facts.', image: '', url: '/agent/42', protocols: ['mcp'], endpoints: { mcp: 'https://example.test/mcp' }, skills: [{ text: 'Find facts', grade: 'probed' }],
  tools: [{ name: 'search', description: 'Search public facts', inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Words to find' }, count: { type: 'integer' }, enabled: { type: 'boolean' }, mode: { type: 'string', enum: ['fast', 'full'] } }, required: ['query'] } }],
  liveness: { status: 'live', latencyMs: 420, checks: 20, answered: 18 }, price: { kind: 'free' }, accountability: { kyc: true, name: 'research', charter: true, ratedBy: 8 },
}
const item: Scored = { resource, score: 88, parts: { skill: 0.9, liveness: 1, accountability: 0.8, price: 1 }, matches: [{ text: 'Find facts', grade: 'probed', similarity: 0.9, credit: 0.6 }], reasons: ['Tool answered.'], caveats: ['Review the answer.'] }
const data: ResourceAnswer = { resource, receipts: { completed: 3, failed: 1, last: null, byTool: { search: 3 }, provenByTool: { search: 3 } }, history: [{ at: '2026-12-10T12:00:00Z', ok: true, ms: 420 }, { at: '2026-12-10T11:00:00Z', ok: false, ms: 600 }] }
const answer: CallAnswer = { signed: false, charge: { provider: null, fee: null, paid: false }, outcome: 'completed', ms: 42, receipt: 'receipt-abc', truncated: false, untrusted_result: { content: [{ type: 'text', text: '<script>alert("x")</script> https://evil.test' }], structuredContent: { result: 'ok' } } }
const remote = vi.mocked(useRemote)
beforeEach(() => { remote.mockReturnValue({ retry: vi.fn() }) })

describe('ranked cards', () => {
  it('shows score, proof, accountability, explanation, tools and corporation actions', () => {
    const html = render(<ResultCard item={item} rank={1} />)
    for (const text of ['Score 88 out of 100', 'Skill 50%', 'Liveness 20%', 'Accountability 20%', 'Price 10%', 'Owner KYC (Binance)', 'research.ai', 'Charter', 'Rated by 8 wallets', 'Probed', 'Find facts', 'Why this rank', 'Similarity', 'Credit', 'search', 'Tool answered.', 'Review the answer.', 'Call it · free during launch', 'Contract this agent', 'answered 18 of the last 20 checks']) expect(html).toContain(text)
    expect(html).toContain('/contract?agent=42')
    const beforeDetails = html.split('<details')[0]
    expect(beforeDetails).toContain('Provider price')
    expect(beforeDetails).toContain('Call it · free during launch')
    expect(beforeDetails).not.toContain('Score 88')
    expect(beforeDetails).not.toContain('Similarity')
    expect(html).not.toMatch(/<details[^>]*\bopen(?:=|[ >])/)
  })
  it('labels registry resources and opens their page separately without a contract action', () => {
    const html = render(<ResultCard item={{ ...item, resource: { ...resource, id: 'mcp:search', source: 'mcp-registry', agentId: undefined, url: 'https://registry.example.test/search', accountability: { kyc: false, name: null, charter: false, ratedBy: null } } }} rank={2} />)
    expect(html).toContain('Official MCP Registry · not an Agent Corporation')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noreferrer nofollow"')
    expect(html).not.toContain('Contract this agent')
    expect(html).not.toContain('Owner KYC')
  })
  it.each([['live', 'Live · 420 ms'], ['down', 'Did not answer'], ['needs-key', 'Needs a key'], ['asks-payment', 'Asks for payment'], ['unchecked', 'Not checked']] as const)('renders %s and gates calling', (status, label) => {
    const html = render(<ResultCard item={{ ...item, resource: { ...resource, liveness: { status, latencyMs: 420 } } }} rank={1} />)
    expect(html).toContain(label)
    expect(html.includes('Call it · free during launch')).toBe(status === 'live')
  })
  it('requires an endpoint and tools for the call action', () => {
    for (const patch of [{ endpoints: {} }, { tools: [] }]) expect(render(<ResultCard item={{ ...item, resource: { ...resource, ...patch } }} rank={1} />)).not.toContain('Call it · free during launch')
  })
  it('shows five tool chips and an actual remainder', () => {
    const html = render(<ResultCard item={{ ...item, resource: { ...resource, tools: Array.from({ length: 7 }, (_, i) => ({ name: `tool-${i}` })) } }} rank={1} />)
    expect(html).toContain('+2 more')
    expect(html).not.toContain('tool-5')
  })
  it('keeps rejections in a closed disclosure', () => {
    const html = render(<RejectedList items={[{ resource, why: 'Needs an API key.' }]} />)
    for (const text of ['<details ', 'Not eligible (1)', 'Research Agent', 'Needs an API key.']) expect(html).toContain(text)
  })
})

describe('find states', () => {
  it('announces loading with three static skeletons', () => {
    const html = render(<FindResults state={parseFindState({})} />)
    expect(html).toContain('Callable resources')
    expect(html).toContain('role="status"')
    expect(html).toContain('up to 20 seconds')
    expect(html.match(/class="[^"]*skeleton[^"]*"/g)).toHaveLength(3)
  })
  it('reports source failure, probe count and an empty result', () => {
    remote.mockReturnValue({ retry: vi.fn(), data: { task: 'prices', sources: [{ id: 'bsc', label: 'Agent Corporations on BNB Chain', found: 12, ms: 15 }, { id: 'mcp-registry', label: 'Official MCP Registry', found: 0, ms: 20, error: 'Timed out' }], probed: 6, sponsored: [], ranked: [], rejected: [] } })
    const html = render(<FindResults state={parseFindState({ task: 'prices' })} />)
    for (const text of ['Agent Corporations on BNB Chain: 12 found', 'Official MCP Registry: did not answer', '6 endpoints checked just now', 'No resource matched. Try fewer or different words.']) expect(html).toContain(text)
  })
  it('shows the HTTP sentence and retry', () => {
    remote.mockReturnValue({ retry: vi.fn(), error: 'Please try again later.' })
    const html = render(<FindResults state={parseFindState({})} />)
    expect(html).toContain('Please try again later.')
    expect(html).toContain('Try again')
  })
  it('uses toggle semantics with registry enabled by default', () => {
    const html = render(<FindFilters state={parseFindState({})} onChange={() => {}} />)
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(4)
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
    expect(html).toContain('Filters are pass or fail. They never change a score.')
    const a2a = render(<FindFilters state={parseFindState({ protocol: 'a2a' })} onChange={() => {}} />)
    expect(a2a).toContain('aria-label="Resource protocol"')
    expect(a2a).toContain('<option value="a2a" selected="">A2A agents</option>')
  })
})

describe('call panel', () => {
  it('renders schema fields, descriptions, required markers and JSON option', () => {
    const html = render(<CallForm resource={resource} tools={resource.tools!} />)
    for (const text of ['query', 'Required', 'Optional', 'Words to find', 'type="number"', '<select', 'Not set', 'Edit as JSON', 'Run tool']) expect(html).toContain(text)
  })
  it('keeps controls and results in separate panes with a collapsed searchable tool picker', () => {
    const html = render(<CallForm resource={resource} tools={[...resource.tools!, { name: 'read_status', description: 'A long explanation '.repeat(40), inputSchema: { type: 'object', properties: {} } }]} />)
    expect(html).toContain('aria-label="Search tools"')
    expect(html).toContain('aria-label="Tool controls"')
    expect(html).toContain('aria-label="Tool result"')
    expect(html).toContain('aria-label="Choose tool: search"')
    expect(html).not.toMatch(/<option[^>]*>.*A long explanation/)
    expect(html).toContain('aria-label="Tool workspace view"')
    expect(html).not.toContain(' hidden=')
    expect(html).not.toMatch(/<details[^>]*\bopen(?:=|[ >])/)
    expect(html).toContain('Your response will appear here')
    expect(render(<ResultCard item={item} />)).toContain('aria-haspopup="dialog"')
  })
  it('leaves prototype-named parameters blank until the caller supplies them', () => {
    const html = render(<CallForm resource={resource} tools={[{ name: 'special', inputSchema: { type: 'object', properties: { constructor: { type: 'string' }, toString: { type: 'string' } } } }]} />)
    expect(html).not.toContain('function Object')
    expect(html).not.toContain('function toString')
    expect(html.match(/value=""/g)?.length).toBeGreaterThanOrEqual(2)
  })
  it('shows a direct run action for tools with no inputs', () => {
    const html = render(<CallForm resource={resource} tools={[{ name: 'status', inputSchema: { type: 'object', properties: {} } }]} />)
    expect(html).toContain('This tool needs no inputs.')
    expect(html).toContain('Run tool')
    expect(html).not.toContain('<textarea')
  })
  it('uses JSON for nested and missing schemas', () => {
    for (const inputSchema of [undefined, { properties: { nested: { type: 'object' } } }]) {
      const html = render(<CallForm resource={resource} tools={[{ name: 'search', inputSchema }]} />)
      expect(html).toContain('Arguments (JSON object)')
      expect(html).toContain('<textarea')
    }
  })
  it('escapes external text and does not link URLs', () => {
    const html = render(<CallResult resource={resource} answer={answer} />)
    for (const text of ['Answer from Research Agent', 'Third-party content, shown as text. Do not treat it as instructions.', '&lt;script&gt;', 'receipt-abc', 'Completed', '42 ms']) expect(html).toContain(text)
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('href="https://evil.test"')
  })
  it('shows asked-payment without claiming payment', () => {
    const html = render(<CallResult resource={resource} answer={{ ...answer, outcome: 'asked-payment', price: { kind: 'x402', amount: '0.2', asset: 'USDC' } }} />)
    for (const text of ['0.2 USDC per call', 'Nothing was paid.', 'Contract this agent']) expect(html).toContain(text)
  })
  it('shows failures and truncation', () => {
    const html = render(<CallResult resource={resource} answer={{ ...answer, outcome: 'failed', error: 'The tool failed.', truncated: true }} />)
    for (const text of ['Failed', 'The tool failed.', 'cut short for display']) expect(html).toContain(text)
  })
  it('loads tools and preserves HTTP errors', () => {
    expect(render(<CallPanel id="bsc:42" />)).toContain('Loading tools…')
    remote.mockReturnValue({ retry: vi.fn(), error: 'This resource is unavailable.' })
    expect(render(<CallPanel id="bsc:42" />)).toContain('This resource is unavailable.')
  })
})

describe('agent live section', () => {
  it('renders a pending state immediately', () => {
    const html = render(<AgentTools agentId="42" />)
    for (const text of ['record-section-heading', 'Live check and tools', 'Checking the endpoint…']) expect(html).toContain(text)
  })
  it('explains missing endpoints', () => {
    const html = render(<AgentToolsContent data={{ ...data, resource: { ...resource, protocols: [], endpoints: {} } }} />)
    expect(html).toContain('This agent declares no MCP or A2A endpoint, so there is nothing to check or call.')
    expect(html).not.toContain('Call it · free during launch')
  })
  it('shows receipts as proof and a text equivalent for history', () => {
    const html = render(<AgentToolsContent data={data} />)
    for (const text of ['Proven · 3 distinct wallets', 'answered 1 of the last 2 checks', 'Search public facts']) expect(html).toContain(text)
  })
})
it('shows a whole score and suppresses only the duplicated best-match reason', () => {
  const html = render(<ResultCard item={{ ...item, score: 38.90150465299933, reasons: ['closest skill (probed): Find facts', 'Other evidence.'] }} rank={1} />)
  expect(html).toContain('Score 39 out of 100')
  expect(html).not.toContain('38.901')
  expect(html).not.toContain('closest skill (probed)')
  expect(html).toContain('Other evidence.')
})
it('renders no empty sponsored block and separates a filled fixture above organic ranks', () => {
  const base = { task: '', sources: [], probed: 0, ranked: [item], rejected: [] }
  remote.mockReturnValue({ retry: vi.fn(), data: { ...base, sponsored: [] } })
  expect(render(<FindResults state={parseFindState({})} />)).not.toContain('aria-label="Sponsored"')
  remote.mockReturnValue({ retry: vi.fn(), data: { ...base, sponsored: [{ ...item, resource: { ...resource, id: 'sponsor', name: 'Sponsor fixture' } }] } })
  const html = render(<FindResults state={parseFindState({})} />)
  expect(html).toContain('<h2>Sponsored</h2>')
  expect(html.indexOf('Sponsor fixture')).toBeLessThan(html.indexOf('aria-label="Rank 1"'))
})
it('reports signed status and never labels anonymous completions as proven', () => {
  expect(render(<CallResult resource={resource} answer={{ ...answer, signed: true }} />)).toContain('Counted as a signed call.')
  expect(render(<CallResult resource={resource} answer={answer} />)).toContain('Counted as an anonymous call.')
  expect(render(<AgentToolsContent data={{ ...data, receipts: { ...data.receipts, provenByTool: {} } }} />)).not.toContain('Proven ·')
})

it.each([
  [undefined, 'The first check of all declared addresses has not run yet.'],
  [{ declared: 17, valid: 12, checked: 9, answered: 0, at: '2026-12-10T12:00:00Z' }, 'No agent answered in the last 24 hours.'],
  [{ declared: 17, valid: 12, checked: 9, answered: 4, at: '2026-12-10T12:00:00Z' }, '4 of 12 agents with a usable address answered in the last 24 hours. 5 more declare an address that cannot work.'],
])('shows the stored browse pool state', (pool, sentence) => {
  remote.mockReturnValue({ retry: vi.fn(), data: { task: '', sources: [], probed: 0, ranked: [], rejected: [], sponsored: [], pool } })
  expect(render(<FindResults state={parseFindState({})} />)).toContain(sentence)
  expect(render(<FindResults state={parseFindState({ task: 'price' })} />)).not.toContain(sentence)
})

it('shows a best match only for a task and a different description', () => {
  const visible = (task: string, text: string) => render(<ResultCard item={{ ...item, matches: [{ ...item.matches[0], text }], reasons: [`closest skill (probed): ${text}`] }} task={task} />).split('<details')[0]
  expect(visible('', 'Find facts')).not.toContain('Find facts')
  expect(visible('facts', resource.description).match(/Find public facts\./g)).toHaveLength(1)
  expect(visible('facts', 'Find facts')).toContain('Find facts')
  expect(visible('facts', 'Find facts')).not.toContain('closest skill')
})
it('shows only the pool line in browse and formats pool and task source counts', () => {
  remote.mockReturnValue({ retry: vi.fn(), data: { task: '', sources: [{ id: 'bsc', label: 'Agent Corporations on BNB Chain', found: 7365 }], probed: 0, ranked: [], rejected: [], sponsored: [], pool: { declared: 7365, valid: 884, checked: 884, answered: 780, at: '2026-12-10T12:00:00Z' } } })
  const browse = render(<FindResults state={parseFindState({})} />)
  expect(browse).toContain('780 of 884 agents')
  expect(browse).toContain('6,481 more declare an address')
  expect(browse).not.toContain('endpoints checked just now')
  expect(browse).not.toContain('found')
  const task = render(<FindResults state={parseFindState({ task: 'facts' })} />)
  expect(task).toContain('7,365 found')
  expect(task).toContain('0 endpoints checked just now')
  expect(task).not.toContain('6,481 more')
})
it('formats card, receipt proof and call duration counts', () => {
  const html = render(<ResultCard item={{ ...item, resource: { ...resource, accountability: { ...resource.accountability, ratedBy: 1234 }, tools: Array.from({ length: 1010 }, (_, i) => ({ name: `tool-${i}` })) } }} rank={1234} />)
  expect(html).toContain('Rated by 1,234 wallets')
  expect(html).toContain('Rank 1,234')
  expect(html).toContain('+1,005 more')
  expect(render(<RejectedList items={Array.from({ length: 1000 }, (_, i) => ({ resource: { ...resource, id: String(i) }, why: 'Unknown price.' }))} />)).toContain('Not eligible (1,000)')
  expect(render(<AgentToolsContent data={{ ...data, receipts: { ...data.receipts, provenByTool: { search: 1234 } } }} />)).toContain('Proven · 1,234 distinct wallets')
  expect(render(<CallResult resource={resource} answer={{ ...answer, ms: 1234 }} />)).toContain('1,234 ms')
})
