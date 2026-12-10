import { describe, expect, it } from 'vitest'
import type { CallAnswer } from '@/lib/find/types'
import { answerText, checkedAgo, formArguments, historyLabel, livenessLabel, parseFindState, priceLabel, schemaFields, serializeFindState, validateArguments } from './helpers'
import { readResponse } from './useRemote'

const schema = { type: 'object', required: ['query', 'count', 'enabled'], properties: {
  query: { type: 'string', description: 'Search words' }, count: { type: 'integer' }, ratio: { type: 'number' }, enabled: { type: 'boolean' }, mode: { type: 'string', enum: ['fast', 'full'] }, optional: { type: 'string' },
} }

describe('task URL state', () => {
  it('defaults to both sources without eligibility filters', () => {
    const state = parseFindState({})
    expect(state.registry).toBe(true)
    expect(serializeFindState(state)).toBe('')
  })
  it('round trips every chip and safely encodes task text', () => {
    const state = parseFindState({ task: 'price & <BNB>', protocol: 'mcp', live: '1', free: '1', kyc: '1', corp: '1', sources: 'bsc' })
    expect(parseFindState(Object.fromEntries(new URLSearchParams(serializeFindState(state))))).toEqual(state)
    expect(serializeFindState(state)).toContain('sources=bsc')
    expect(serializeFindState(state)).not.toContain('<BNB>')
  })
  it('accepts A2A URLs and drops invalid protocol values', () => {
    expect(parseFindState({ protocol: 'a2a' }).protocol).toBe('a2a')
    expect(parseFindState({ protocol: 'invalid', live: 'true' }).protocol).toBe('')
    expect(parseFindState({ live: 'true' }).live).toBe(false)
  })
})

describe('schema arguments', () => {
  it('describes primitives, required fields, descriptions and enums', () => {
    const fields = schemaFields(schema)!
    expect(fields[0]).toMatchObject({ name: 'query', type: 'string', required: true, description: 'Search words' })
    expect(fields[4].options).toEqual(['fast', 'full'])
    expect(schemaFields({ properties: { mode: { enum: ['a', 'b'] } } })?.[0].options).toEqual(['a', 'b'])
  })
  it.each([undefined, {}, { properties: { nested: { type: 'object' } } }, { properties: { rows: { type: 'array' } } }])('uses JSON for unsupported schema %j', value => {
    expect(schemaFields(value)).toBeNull()
  })
  it('keeps scalar types and omits optional blanks', () => {
    const args = formArguments(schemaFields(schema)!, { query: 'BNB', count: '2', ratio: '0.5', enabled: false, mode: '"fast"', optional: '' })
    expect(args).toEqual({ query: 'BNB', count: 2, ratio: 0.5, enabled: false, mode: 'fast' })
    expect(validateArguments(args, schema)).toEqual({})
  })
  it('preserves omitted booleans and distinguishes explicit false when editing JSON as fields', () => {
    const fields = schemaFields({ properties: { enabled: { type: 'boolean' } }, required: ['enabled'] })!
    expect(formArguments(fields, {})).toEqual({})
    expect(formArguments(fields, { enabled: '' })).toEqual({})
    expect(formArguments(fields, { enabled: false })).toEqual({ enabled: false })
    expect(validateArguments(formArguments(fields, {}), { required: ['enabled'] })).toEqual({ enabled: 'This field is required.' })
  })
  it('reports missing fields, type errors and enum violations', () => {
    expect(validateArguments({ query: ' ', count: 1.5, enabled: 'false', mode: 'other' }, schema)).toEqual({ query: 'This field is required.', count: 'Enter a whole number.', enabled: 'Enter a boolean value.', mode: 'Choose a listed value.' })
    expect(validateArguments([], schema)).toEqual({ _json: 'Arguments must be a JSON object.' })
    expect(validateArguments(null, schema)).toEqual({ _json: 'Arguments must be a JSON object.' })
    expect(validateArguments({ count: Infinity }, schema).count).toBe('Enter a whole number.')
  })
  it('does not treat special property names as inherited values', () => {
    const special = JSON.parse('{"properties":{"__proto__":{"type":"string"}},"required":["__proto__"]}')
    expect(formArguments(schemaFields(special)!, JSON.parse('{"__proto__":"safe"}'))).toEqual(JSON.parse('{"__proto__":"safe"}'))
  })
})

describe('resource labels', () => {
  it.each([['live', 'Live · 420 ms'], ['down', 'Did not answer'], ['needs-key', 'Needs a key'], ['asks-payment', 'Asks for payment'], ['unchecked', 'Not checked']] as const)('labels %s', (status, label) => {
    expect(livenessLabel({ status, latencyMs: 420 })).toBe(label)
  })
  it('only shows a history ratio with enough actual checks', () => {
    expect(historyLabel({ status: 'live', checks: 20, answered: 18 })).toBe('answered 18 of the last 20 checks')
    expect(historyLabel({ status: 'live', checks: 4, answered: 4 })).toBe('')
    expect(historyLabel({ status: 'live', checks: 20 })).toBe('')
  })
  it('labels elapsed time without inventing a timestamp', () => {
    const now = Date.parse('2026-12-10T12:03:00Z')
    expect(checkedAgo('2026-12-10T12:00:00Z', now)).toBe('checked 3 min ago')
    expect(checkedAgo('2026-12-10T12:03:00Z', now)).toBe('checked just now')
    expect(checkedAgo('invalid', now)).toBe('')
    expect(checkedAgo(undefined, now)).toBe('')
  })
  it('uses only published price information', () => {
    expect(priceLabel({ kind: 'free' })).toBe('Answered a call without payment')
    expect(priceLabel({ kind: 'x402', amount: '0.1', asset: 'USDC' })).toBe('Asks 0.1 USDC per call (x402)')
    expect(priceLabel({ kind: 'x402' })).toBe('Says it charges per call (x402)')
    expect(priceLabel({ kind: 'unknown' })).toBe('Price not published')
  })
})

describe('untrusted answer text', () => {
  const base: CallAnswer = { signed: false, charge: { provider: null, fee: null, paid: false }, outcome: 'completed', ms: 30, receipt: 'receipt', truncated: false }
  it('extracts text and structured JSON without interpreting content', () => {
    expect(answerText({ ...base, untrusted_result: { content: [{ type: 'text', text: '<script>bad()</script>' }, { type: 'image' }], structuredContent: { price: 12 } } })).toEqual({ texts: ['<script>bad()</script>', '{\n  "price": 12\n}'], cut: false })
  })
  it('caps all blocks together at 20000 characters', () => {
    const result = answerText({ ...base, untrusted_result: { content: [{ type: 'text', text: 'a'.repeat(19999) }, { type: 'text', text: 'bc' }], structuredContent: { more: true } } })
    expect(result.texts.join('').length).toBe(20000)
    expect(result.texts[1]).toBe('b')
    expect(result.cut).toBe(true)
  })
  it('honors server truncation even with no content', () => {
    expect(answerText({ ...base, truncated: true })).toEqual({ texts: [], cut: true })
  })
  it('keeps the exact HTTP error sentence', async () => {
    await expect(readResponse(new Response(JSON.stringify({ error: 'This tool is not available.' }), { status: 404 }))).rejects.toThrow('This tool is not available.')
  })
})

it('formats counts and latency with a stable thousands separator', () => {
  expect(livenessLabel({ status: 'live', latencyMs: 1500 })).toBe('Live · 1,500 ms')
  expect(historyLabel({ status: 'live', checks: 7365, answered: 6481 })).toBe('answered 6,481 of the last 7,365 checks')
  expect(checkedAgo('2026-12-09T12:00:00Z', Date.parse('2026-12-10T12:00:00Z'))).toBe('checked 1,440 min ago')
})
