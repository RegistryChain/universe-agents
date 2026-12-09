import { describe, expect, it } from 'vitest'
import { LIMIT_TOKENS, type EnforcedResult, type EnforcedLimit } from '@/lib/bsc/safe'
import { aboveSanityMaximum, amountInput, errorText, limitText, ownerGate, percentSpent, periodText, same, setupStep, spendingKey, suggestedDeposit, utc } from './model'
const owner = '0x1111111111111111111111111111111111111111', agent = '0x2222222222222222222222222222222222222222'
const limit: EnforcedLimit = { token: 'USDT', tokenAddress: LIMIT_TOKENS.USDT, decimals: 18, amount: '50', amountExact: '50', spent: '30', spentExact: '30', left: '20', leftExact: '20', resetMinutes: 1440, nextResetAt: 86400, transfers: 1, paused: false }
const ready: EnforcedResult = { status: 'ok', safe: owner, owners: [owner], threshold: 1, moduleEnabled: true, delegates: [{ delegate: agent, isAgentWallet: true, limits: [limit] }] }
describe('treasury console decisions', () => {
  it('parses exact amounts without rounding, exponents, negative values or overflow', () => {
    expect(amountInput('0.000000000000000001')).toBe(1n)
    expect(amountInput('0')).toBe(0n)
    for (const value of ['1.0000000000000000001', '-1', '1e3', '', 'NaN', '79228162515']) expect(() => amountInput(value)).toThrow()
  })
  it('requires acknowledgement strictly above each sanity maximum', () => {
    for (const token of [LIMIT_TOKENS.USDT, LIMIT_TOKENS.USDC]) { expect(aboveSanityMaximum(token, amountInput('1000'))).toBe(false); expect(aboveSanityMaximum(token, amountInput('1000') + 1n)).toBe(true) }
    expect(aboveSanityMaximum(LIMIT_TOKENS.BNB, amountInput('0.05'))).toBe(false)
    expect(aboveSanityMaximum(LIMIT_TOKENS.BNB, amountInput('0.05') + 1n)).toBe(true)
  })
  it('resumes from none, Safe only, disabled module and ready, failing closed on read failure', () => {
    expect(setupStep({ status: 'none', safe: owner })).toBe('none')
    expect(setupStep({ ...ready, delegates: [] })).toBe('safe-only')
    expect(setupStep({ ...ready, moduleEnabled: false })).toBe('module-off')
    expect(setupStep(ready)).toBe('ready')
    expect(setupStep({ status: 'unavailable', safe: owner })).toBe('unavailable')
  })
  it('gates current Safe owners, threshold and multiple-owner treasuries', () => {
    expect(ownerGate({ status: 'none', safe: owner }, owner, owner)).toBe(true)
    expect(ownerGate({ status: 'none', safe: owner }, agent, owner)).toBe(false)
    expect(ownerGate(ready, owner, agent)).toBe(true)
    expect(ownerGate(ready, agent, owner)).toBe(false)
    expect(ownerGate(ready, null, owner)).toBe(false)
    expect(ownerGate({ ...ready, threshold: 2 }, owner, owner)).toBe(false)
    expect(ownerGate({ ...ready, owners: [owner, agent] }, owner, owner)).toBe(false)
    expect(ownerGate({ status: 'unavailable', safe: owner }, owner, owner)).toBe(false)
  })
  it('uses period wording, exact left values and explicit UTC resets', () => {
    expect([0, 1, 90, 1440, 10080].map(periodText)).toEqual(['one time, no reset', '1 minute', '90 minutes', '1 day', '1 week'])
    expect(limitText(limit)).toBe('30 of 50 USDT spent · 20 left · resets 1970-01-02 00:00:00 UTC')
    expect(limitText(limit, false)).toContain('0 left while spending is off')
    expect(limitText({ ...limit, nextResetAt: null })).toContain('no reset')
    expect(percentSpent(limit)).toBe(60)
    expect(percentSpent({ ...limit, amountExact: '0' })).toBe(0)
    expect(percentSpent({ ...limit, spentExact: '60' })).toBe(100)
    expect(utc(0)).toBe('1970-01-01 00:00:00 UTC')
  })
  it('keeps every owner separate from spending keys and suggests three exact periods', () => {
    expect(spendingKey(agent, [owner])).toBe(agent)
    for (const key of [owner, LIMIT_TOKENS.BNB, 'bad']) expect(() => spendingKey(key, [owner])).toThrow()
    expect(suggestedDeposit(ready, 'USDT')).toBe('150')
    expect(suggestedDeposit(ready, 'BNB')).toBe('')
    expect(suggestedDeposit({ status: 'none', safe: owner }, 'USDT')).toBe('')
    expect(same(owner, owner.toUpperCase())).toBe(true)
    expect(same('', '')).toBe(false)
    expect(errorText(new Error('reason'))).toBe('reason')
    expect(errorText(null)).toContain('Try again')
  })
})
