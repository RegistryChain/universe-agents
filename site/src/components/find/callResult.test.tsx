import { renderToStaticMarkup as render } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CallAnswer, Resource } from '@/lib/find/types'
import { CallResponseBody, CallResult, presentResponse } from './CallResult'

const resource: Resource = { id: 'bsc:42', source: 'bsc', agentId: '42', name: 'Example Agent', description: '', image: '', url: '/agent/42', protocols: ['mcp'], endpoints: {}, skills: [], liveness: { status: 'live' }, price: { kind: 'unknown' }, accountability: { kyc: false, name: null, charter: false, ratedBy: null } }
const base: CallAnswer = { signed: false, charge: { provider: null, fee: null, paid: false }, outcome: 'completed', ms: 1234, receipt: 'receipt-one', truncated: false }
const body = (answer: CallAnswer, view: 'readable' | 'json' = 'readable') => render(<CallResponseBody response={presentResponse(answer)} view={view} />)

describe('readable tool responses', () => {
  it('shows structured scalar fields and collapses nested data instead of a JSON dump', () => {
    const answer = { ...base, untrusted_result: { structuredContent: { tokenName: 'Example', current_price: 12.34, active: false, supply: null, details: { network: 'Base' }, markets: ['A', 'B'] } } }
    const html = body(answer)
    for (const text of ['Token Name', 'Current price', '12.34', 'false', 'null', 'Details', '1 field', 'Markets', '2 items']) expect(html).toContain(text)
    expect(html).toContain('<dl')
    expect(html).not.toContain('<pre')
    expect(html).not.toMatch(/<details[^>]*\bopen(?:=|[ >])/)
    expect(html).not.toContain('$12.34')
  })
  it('parses JSON text and deduplicates structured content even when keys are reordered', () => {
    const answer = { ...base, untrusted_result: { structuredContent: { price: 1, name: 'Sample' }, content: [{ type: 'text', text: '{"name":"Sample","price":1}' }, { type: 'text', text: 'Provider note' }] } }
    const response = presentResponse(answer)
    expect(response.blocks).toHaveLength(1)
    expect(response.additional).toHaveLength(1)
    expect(response.text).toBe('Price: 1\nName: Sample\n\nProvider note')
    expect(body({ ...base, untrusted_result: { content: [{ type: 'text', text: '{"count":3}' }] } })).toContain('Count')
  })
  it('collapses prose plus repeated JSON beside structured fields while retaining notes for copying', () => {
    const note = 'How the agent works\n\n{"name":"Example","status":"ready"}'
    const answer = { ...base, untrusted_result: { structuredContent: { name: 'Example', status: 'ready' }, content: [{ type: 'text', text: note }] } }
    const response = presentResponse(answer)
    const html = body(answer)
    expect(html.split('<details')[0]).toContain('Example')
    expect(html.split('<details')[0]).not.toContain('How the agent works')
    expect(html).toContain('Additional provider text')
    expect(html).toContain('How the agent works')
    expect(html).not.toMatch(/<details[^>]*\bopen(?:=|[ >])/)
    expect(response.text).toContain(note)
    expect(response.additional).toHaveLength(1)
  })
  it('keeps plaintext-only responses directly visible and bounds additional provider notes', () => {
    const plain = body({ ...base, untrusted_result: { content: [{ type: 'text', text: 'A direct answer.' }] } })
    expect(plain).toContain('A direct answer.')
    expect(plain).not.toContain('<details')
    const answer = { ...base, untrusted_result: { structuredContent: { status: 'ok' }, content: [{ type: 'text', text: 'n'.repeat(50000) }] } }
    expect(presentResponse(answer).cut).toBe(true)
    expect(body(answer)).toContain('Additional provider text')
    expect(body(answer)).not.toContain('n'.repeat(2001))
  })
  it('renders provider HTML and URLs as escaped text and never executable links or media', () => {
    const html = body({ ...base, untrusted_result: { content: [{ type: 'text', text: '<script>alert(1)</script>\nhttps://example.test' }, { type: 'image' }], structuredContent: { '<img onerror="bad()">': '<b>untrusted</b>' } } })
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('&lt;b&gt;untrusted&lt;/b&gt;')
    expect(html).toContain('1 non-text block is available in JSON.')
    expect(html).not.toMatch(/<(script|img|a)\b/)
  })
  it('keeps structured false and null values instead of treating them as missing', () => {
    expect(presentResponse({ ...base, untrusted_result: { structuredContent: false } }).text).toBe('false')
    expect(presentResponse({ ...base, untrusted_result: { structuredContent: null } }).text).toBe('null')
  })
  it('keeps objects and lists inside an array collapsed until selected', () => {
    const html = body({ ...base, untrusted_result: { structuredContent: [{ name: 'First' }, ['one', 'two']] } })
    expect(html).toContain('Item 1')
    expect(html).toContain('Item 2')
    expect(html.match(/<details\b/g)).toHaveLength(2)
    expect(html).not.toMatch(/<details[^>]*\bopen(?:=|[ >])/)
  })
  it('bounds property counts, arrays, nesting and long text with explicit notices', () => {
    const wide = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`key_${i}`, i]))
    const answer = { ...base, untrusted_result: { structuredContent: { wide, list: Array.from({ length: 100 }, (_, i) => i), deep: { a: { b: { c: { never_rendered: 'hidden' } } } }, long: 'x'.repeat(50000) } } }
    const response = presentResponse(answer)
    const html = body(answer)
    expect(response.cut).toBe(true)
    expect(html).toContain('8 more fields are available in JSON.')
    expect(html).toContain('88 more items are available in JSON.')
    expect(html).toContain('Open JSON to inspect deeper data.')
    expect(html).not.toContain('never_rendered')
    expect(html).not.toContain('x'.repeat(2001))
    expect(html.length).toBeLessThan(16000)
  })
  it('bounds many response blocks and total visible text', () => {
    const response = presentResponse({ ...base, untrusted_result: { content: Array.from({ length: 100 }, (_, i) => ({ type: 'text', text: `${i}: ${'x'.repeat(2500)}` })) } })
    expect(response.blocks).toHaveLength(12)
    expect(response.text.length).toBeLessThan(20500)
    expect(response.cut).toBe(true)
  })
  it('keeps JSON as a separate escaped view of the complete tool result', () => {
    const answer = { ...base, untrusted_result: { content: [{ type: 'text', text: '<script>unsafe</script>' }], structuredContent: { score: 1 } } }
    const response = presentResponse(answer)
    expect(JSON.parse(response.json)).toEqual(answer.untrusted_result)
    expect(body(answer, 'json')).toContain('aria-label="Tool result JSON"')
    expect(body(answer, 'json')).toContain('&lt;script&gt;')
    expect(body(answer, 'json')).not.toContain('<script>')
    expect(body(answer, 'json')).not.toContain('<dl')
  })
  it('caps raw JSON and warns that copying is also limited', () => {
    const answer = { ...base, untrusted_result: { structuredContent: { value: 'x'.repeat(120000) } } }
    expect(presentResponse(answer).json.length).toBe(100002)
    expect(body(answer, 'json')).toContain('JSON was cut short for display and copying.')
  })
})

describe('call outcome and receipt', () => {
  it('shows format choices, status, latency and hash-only receipt details', () => {
    const html = render(<CallResult answer={{ ...base, untrusted_result: { structuredContent: { result: 'ok' } } }} resource={resource} />)
    for (const text of ['Answer from Example Agent', 'Completed', '1,234 ms', 'Readable', 'JSON', 'Copy response', 'receipt-one', 'Counted as an anonymous call.', 'stores hashes of this call, not its content']) expect(html).toContain(text)
    expect(html).toContain('aria-selected="true"')
    expect(html).not.toContain('<pre')
  })
  it('preserves failure and server truncation notices', () => {
    const html = render(<CallResult answer={{ ...base, outcome: 'failed', error: '<script>failure</script>', truncated: true }} resource={resource} />)
    for (const text of ['Failed', 'role="alert"', '&lt;script&gt;failure&lt;/script&gt;', 'cut short for display']) expect(html).toContain(text)
  })
  it('keeps payment demands distinct from executed payments and supports signed receipts', () => {
    const html = render(<CallResult answer={{ ...base, signed: true, outcome: 'asked-payment', price: { kind: 'x402', amount: '0.2', asset: 'USDC' } }} resource={resource} />)
    for (const text of ['Asks for payment', '0.2 USDC per call', 'Nothing was paid.', 'Contract this agent', 'Counted as a signed call.']) expect(html).toContain(text)
    expect(html).toContain('href="/contract?agent=42"')
  })
})
