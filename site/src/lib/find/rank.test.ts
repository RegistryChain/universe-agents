import { describe, expect, it } from 'vitest'
import { resource } from './fixtures'
import { gradeWeight, ineligible, livenessScore, rank, similarity } from './rank'
import type { FindRequest, Grade, Liveness } from './types'
describe('lexical ranking', () => {
  it('tokenises case, punctuation and stop words without inventing semantics', () => {
    expect(similarity('THE TOKEN-price!', 'token price')).toBeCloseTo(1)
    expect(similarity('price', 'quote')).toBe(0)
    expect(similarity('', 'price')).toBe(0)
    expect(similarity('a the of', 'price')).toBe(0)
  })
  it('gives rarer words higher IDF and repeated words term frequency', () => {
    expect(similarity('rare', 'common rare', ['common rare', 'common', 'common'])).toBeGreaterThan(similarity('common', 'common rare', ['common rare', 'common', 'common']))
    expect(similarity('price', 'price price token')).toBeGreaterThan(similarity('price', 'price token'))
  })
  it.each(Object.entries(gradeWeight))('uses %s credit', (grade, weight) => {
    const r = rank([resource({ skills: [{ text: 'token price', grade: grade as Grade }] })], { task: 'token price' }).ranked[0]
    expect(r.parts.skill).toBeCloseTo(weight)
    expect(r.score).toBeCloseTo(100 * (weight * 0.5 + 0.4 * 0.2 + 0.4 * 0.1))
  })
  it('orders grades, combines top five credits with normalised geometric weights', () => {
    const all = (['claimed', 'probed', 'attested', 'proven'] as Grade[]).map((grade) => resource({ id: grade, skills: [{ text: 'price', grade }] }))
    expect(rank(all, { task: 'price' }).ranked.map((r) => r.resource.id)).toEqual(['proven', 'attested', 'probed', 'claimed'])
    const mixed = resource({ skills: [...all.flatMap((r) => r.skills), { text: 'price', grade: 'claimed' }, { text: 'price', grade: 'claimed' }] })
    expect(rank([mixed], { task: 'price' }).ranked[0].parts.skill).toBeCloseTo((1 + 0.8 / 2 + 0.65 / 4 + 0.4 / 8 + 0.4 / 16) / 1.9375)
  })
  it('browses by best grade and separates accountability from registry listings', () => {
    const full = resource({ skills: [{ text: 'weather', grade: 'proven' }], liveness: { status: 'live', latencyMs: 400 }, price: { kind: 'free' }, accountability: { kyc: true, name: 'alice', charter: true, ratedBy: 5 } })
    expect(rank([full], { task: '' }).ranked[0].score).toBeCloseTo(100)
    const listing = rank([{ ...full, source: 'mcp-registry' }], { task: '' }).ranked[0]
    expect(listing.parts.accountability).toBe(0)
    expect(listing.caveats).toContain('no accountable owner on record')
  })
  it.each<[Partial<FindRequest>, ReturnType<typeof resource>, string]>([
    [{ protocol: 'a2a' }, resource(), 'Does not offer A2A.'],
    [{ live: true }, resource(), 'Endpoint has not been checked.'],
    [{ live: true }, resource({ liveness: { status: 'down' } }), 'Endpoint did not answer a free probe.'],
    [{ free: true }, resource({ price: { kind: 'x402' } }), 'Asks for payment.'],
    [{ kyc: true }, resource(), 'No Binance KYC token on record.'],
    [{ corp: true }, resource({ source: 'mcp-registry' }), 'Not an Agent Corporation.'],
  ])('rejects eligibility independently: %j', (q, r, reason) => {
    expect(ineligible(r, { task: '', ...q })).toBe(reason)
    const result = rank([r], { task: '', ...q }); expect(result.ranked).toHaveLength(0); expect(result.rejected[0].why).toBe(reason)
  })
  it('does not reject unpublished prices as a payment request, and explains evidence', () => {
    expect(ineligible(resource(), { task: '', free: true })).toBeNull()
    const result = rank([resource()], { task: 'price' }, { 'bsc:1': 3 }).ranked[0]
    expect(result.caveats).toContain('relevant skills are self-declared only')
    expect(result.caveats).toContain('price not published')
    expect(result.reasons).toContain('3 completed calls through Open Agent')
  })
  it.each<[Liveness, number]>([
    [{ status: 'down' }, 0], [{ status: 'live', latencyMs: 1499 }, 1], [{ status: 'live', latencyMs: 1500 }, 0.85], [{ status: 'live', latencyMs: 4000 }, 0.7], [{ status: 'needs-key' }, 0.3], [{ status: 'asks-payment' }, 0.6], [{ status: 'unchecked' }, 0.4], [{ status: 'live', latencyMs: 10, checks: 10, answered: 6 }, 0.8],
  ])('scores liveness %j', (l, expected) => expect(livenessScore(l)).toBeCloseTo(expected))
})
it('handles no skills and readable versus unpublished payment prices', () => {
  const paid = resource({ price: { kind: 'x402', amount: '10' }, skills: [] })
  const result = rank([paid], { task: 'price' }).ranked[0]
  expect(result.parts.skill).toBe(0); expect(result.parts.price).toBe(0.6)
  expect(result.caveats).toContain('no skill clearly matches the task')
  expect(rank([resource({ price: { kind: 'x402' } })], { task: '' }).ranked[0].parts.price).toBe(0.4)
})
