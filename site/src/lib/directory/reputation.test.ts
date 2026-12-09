import { describe, expect, it } from 'vitest'

import { readReputation } from './reputation'

describe('readReputation', () => {
  it('maps the indexed shape and prefers the average per wallet', () => {
    expect(readReputation({ ratings: { count: 9, uniqueReviewers: 7, avg: 90, walletAvg: 100 }, trust: { ranked: true } })).toEqual({
      ratings: 9, wallets: 7, average: 100, averagePerWallet: true, ranked: true, hasRatings: true,
    })
  })

  it('ranks by distinct wallets, with five as the threshold', () => {
    expect(readReputation({ ratings: { count: 50, uniqueReviewers: 4 }, trust: { ranked: true } }).ranked).toBe(false)
    expect(readReputation({ ratings: { count: 5, uniqueReviewers: 5 } }).ranked).toBe(true)
  })

  it('supports older entry averages and retains a real zero rating', () => {
    expect(readReputation({ ratings: { count: 1, uniqueReviewers: 1, avg: 0 } })).toMatchObject({ average: 0, averagePerWallet: false, hasRatings: true })
  })

  it.each([undefined, null, [], 'ratings', {}, { checks: { total: 100 } }, { ratings: { count: 0, uniqueReviewers: 0, avg: 0 } }])(
    'does not turn missing ratings or automated checks into a score: %j', (raw) => {
      expect(readReputation(raw)).toMatchObject({ hasRatings: false, average: null })
    },
  )

  it.each([-1, NaN, Infinity, -Infinity, '7', {}, [], true, 7n])('leaves invalid numbers out: %s', (value) => {
    expect(readReputation({ ratings: { count: value, uniqueReviewers: value, avg: value, walletAvg: value } })).toMatchObject({
      ratings: null, wallets: null, average: null, ranked: null, hasRatings: false,
    })
  })

  it('rejects fractional and unsafe counts, and falls back from an invalid wallet average', () => {
    expect(readReputation({ ratings: { count: 1.5, uniqueReviewers: Number.MAX_SAFE_INTEGER + 1 } })).toMatchObject({ ratings: null, wallets: null })
    expect(readReputation({ ratings: { count: 1, avg: 75, walletAvg: Infinity } })).toMatchObject({ average: 75, averagePerWallet: false })
  })
})
