import { describe, expect, it } from 'vitest'
import { LIMIT_TOKENS, type EnforcedResult, type EnforcedLimit } from '@/lib/bsc/safe'
import { aboveSanityMaximum, amountInput, connectSpendingKey, errorText, paymentDecision, limitText, ownerGate, percentSpent, periodText, same, setupStep, spendingKey, suggestedDeposit, utc } from './model'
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


describe('spending-key payment decisions', () => {
  const recipient = '0x3333333333333333333333333333333333333333'
  const payment = { token: LIMIT_TOKENS.USDT, recipient, amount: '20' }
  const decide = (overrides: Partial<Parameters<typeof paymentDecision>[2]> = {}, state: EnforcedResult = ready, balance: bigint | null = amountInput('100'), gas: bigint | null = 1n, account: string | null = agent) => paymentDecision(state, account, { ...payment, ...overrides }, balance, gas)
  const changedLimit = (changes: Partial<EnforcedLimit>): EnforcedResult => ({ ...ready, delegates: [{ delegate: agent, isAgentWallet: true, limits: [{ ...limit, ...changes }] }] })
  it('allows the exact remaining allowance and preserves wei precision', () => {
    expect(decide()).toEqual({ allowed: true, amount: amountInput('20'), recipient, warning: null })
    expect(decide({ amount: '0.000000000000000001' }, ready, 1n)).toMatchObject({ allowed: true, amount: 1n })
    expect(decide({ amount: '20.000000000000000001' })).toEqual({ allowed: false, message: 'This amount is above what this key has left this period.' })
  })
  it.each(['none', 'unavailable'] as const)('refuses a %s treasury', (status) => {
    expect(decide({}, { status, safe: owner })).toEqual({ allowed: false, message: 'The treasury could not be read. Refresh before paying.' })
  })
  it('refuses disabled spending and a revoked or unconnected key', () => {
    expect(decide({}, { ...ready, moduleEnabled: false })).toEqual({ allowed: false, message: 'Spending is off. Ask the owner to turn it on.' })
    for (const account of [owner, recipient, null]) expect(decide({}, ready, 100n, 1n, account)).toEqual({ allowed: false, message: connectSpendingKey })
    expect(decide({}, { ...ready, delegates: [] })).toEqual({ allowed: false, message: connectSpendingKey })
  })
  it('refuses a missing, paused or unsupported token limit', () => {
    expect(decide({ token: LIMIT_TOKENS.USDC })).toEqual({ allowed: false, message: 'This key has no limit for this token.' })
    expect(decide({}, changedLimit({ paused: true, amountExact: '0', leftExact: '0' }))).toEqual({ allowed: false, message: 'This key is paused for this token. Ask the owner to change its limit.' })
    expect(decide({}, changedLimit({ decimals: 6 }))).toEqual({ allowed: false, message: 'This form only supports tokens with 18 decimals.' })
  })
  it.each(['', 'bad', LIMIT_TOKENS.BNB])('refuses the invalid or zero recipient %s', (recipient) => {
    expect(decide({ recipient })).toEqual({ allowed: false, message: 'Enter a valid non-zero recipient address.' })
  })
  it.each(['', '-1', '1e3', '0.0000000000000000001'])('refuses invalid amount %s', (amount) => {
    expect(decide({ amount })).toEqual({ allowed: false, message: 'Enter an amount with no more than 18 decimal places.' })
  })
  it('refuses zero, overflow, insufficient funds and unavailable balances', () => {
    expect(decide({ amount: '0' })).toEqual({ allowed: false, message: 'Enter a positive amount.' })
    expect(decide({ amount: '79228162515' })).toEqual({ allowed: false, message: 'This amount is above the allowance contract limit.' })
    expect(decide({}, ready, amountInput('20') - 1n)).toEqual({ allowed: false, message: 'The treasury does not have enough of this token.' })
    expect(decide({}, ready, null)).toEqual({ allowed: false, message: 'The treasury balance could not be read. Try again.' })
    expect(decide({}, ready, amountInput('100'), null)).toEqual({ allowed: false, message: 'This key’s BNB balance could not be read. Try again.' })
    expect(decide({}, ready, amountInput('100'), 0n)).toEqual({ allowed: false, message: 'This key has no BNB for gas.' })
  })
  it('warns but allows payments to the treasury or the key itself', () => {
    expect(decide({ recipient: ready.safe })).toMatchObject({ allowed: true, warning: 'The recipient is the treasury itself. This still uses this key’s allowance.' })
    expect(decide({ recipient: agent })).toMatchObject({ allowed: true, warning: 'The recipient is this spending key itself.' })
  })
})
