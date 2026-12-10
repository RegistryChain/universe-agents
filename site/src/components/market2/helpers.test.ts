import { describe, expect, it } from 'vitest'
import { curlText, domainHref, networkList, parseMarketState, priceLabel, serializeMarketState, servicesUrl, statusLabel, timeAgo } from './helpers'
import { ApiError, readResponse } from './useRemote'

describe('paid service URL state', () => {
  it('round trips every filter and a zero-based page number', () => {
    const state = parseMarketState({ q: ' web & search ', category: 'Search', network: 'eip155:56', verified: '1', kyc: '1', declared: '1', bnb: '1', source: 'bsc', sort: 'price-desc', offset: '4' })
    expect(state.q).toBe('web & search')
    expect(state.page).toBe(4)
    expect(parseMarketState(Object.fromEntries(new URLSearchParams(serializeMarketState(state))))).toEqual(state)
    const api = new URL(servicesUrl(state), 'https://example.test')
    expect(api.searchParams.get('offset')).toBe('100')
    expect(api.searchParams.get('limit')).toBe('25')
    expect(api.searchParams.get('network')).toBe('BNB Chain')
  })
  it('omits default filters and resets invalid values', () => {
    expect(serializeMarketState(parseMarketState({}))).toBe('')
    expect(parseMarketState({ source: 'unknown', sort: 'toString', verified: 'true', offset: '-2' })).toEqual(parseMarketState({}))
    for (const offset of ['NaN', 'Infinity', '1.5', '9007199254740991']) expect(parseMarketState({ offset }).page).toBe(0)
  })
  it.each(['featured', 'price-asc', 'price-desc', 'used', 'checked'])('preserves %s order and the bazaar source', sort => {
    const state = parseMarketState({ sort, source: 'bazaar' })
    expect(state.sort).toBe(sort)
    expect(parseMarketState(Object.fromEntries(new URLSearchParams(serializeMarketState(state))))).toEqual(state)
  })
})

describe('paid service labels', () => {
  it('prints single and range prices without rounding small prices away', () => {
    expect(priceLabel({ priceMin: .004, priceMax: .004, currency: 'USD' })).toBe('$0.004')
    expect(priceLabel({ priceMin: .001, priceMax: .007, currency: 'USD' })).toBe('$0.001 to $0.007')
    expect(priceLabel({ priceMin: .000000001, priceMax: .000000001, currency: 'USD' })).toBe('$0.000000001')
    expect(priceLabel({ priceMin: 0, priceMax: 0, currency: 'USD' })).toBe('$0')
  })
  it('does not guess missing prices or currency', () => {
    for (const patch of [{ priceMin: null }, { priceMax: null }, { currency: null }]) expect(priceLabel({ priceMin: .004, priceMax: .004, currency: 'USD', ...patch })).toBe('Price not readable')
  })
  it('names networks, limits the list and counts the remainder', () => {
    expect(networkList(['eip155:56', 'eip155:8453'])).toBe('BNB Chain · Base')
    expect(networkList(['Base', 'BNB Chain', 'Ethereum', 'Solana', 'Other'])).toBe('Base · BNB Chain · Ethereum · +2')
    expect(networkList([])).toBe('—')
  })
  it('uses elapsed minutes, hours and days with a missing-time fallback', () => {
    const now = Date.parse('2026-12-10T12:00:00Z')
    expect(timeAgo(null, now)).toBe('Not checked')
    expect(timeAgo('invalid', now)).toBe('Not checked')
    expect(timeAgo('2026-12-10T12:00:01Z', now)).toBe('just now')
    expect(timeAgo('2026-12-10T11:58:00Z', now)).toBe('2 min ago')
    expect(timeAgo('2026-12-10T09:00:00Z', now)).toBe('3 h ago')
    expect(timeAgo('2026-12-08T12:00:00Z', now)).toBe('2 d ago')
  })
  it.each([
    ['verified', '✓ Verified live'], ['changed', 'Price changed'], ['no-payment-asked', 'Answered without asking for payment'], ['down', 'Did not answer'], ['unchecked', 'Not checked'],
  ] as const)('uses the required words for %s', (status, label) => expect(statusLabel(status)).toBe(label))
})

describe('untrusted endpoint text', () => {
  it('builds an unpaid GET and POST command with an explicit URL', () => {
    expect(curlText('https://api.test/search?q=cat&n=1', 'GET')).toBe("curl -i -X 'GET' --url 'https://api.test/search?q=cat&n=1'")
    expect(curlText('https://api.test/search', 'POST')).toBe("curl -i -X 'POST' -H 'Content-Type: application/json' --data '{}' --url 'https://api.test/search'")
  })
  it('shell-quotes apostrophes, substitutions and even methods', () => {
    expect(curlText("https://api.test/a'$(id)", "GET'; echo bad")).toBe("curl -i -X 'GET'\\''; echo bad' --url 'https://api.test/a'\\''$(id)'")
  })
  it('only permits HTTPS domain links without credentials', () => {
    expect(domainHref('api.example.test')).toBe('https://api.example.test/')
    expect(domainHref('https://api.example.test')).toBe('https://api.example.test/')
    for (const domain of ['javascript:alert(1)', 'data:text/html,test', 'http://api.test', 'https://user:pass@api.test']) expect(domainHref(domain)).toBeNull()
  })
})

describe('API responses', () => {
  it.each([400, 404, 429, 503])('preserves the API sentence and HTTP %s', async status => {
    const promise = readResponse(new Response(JSON.stringify({ error: 'The catalogue is being built. Try again in a few minutes.' }), { status }))
    await expect(promise).rejects.toMatchObject({ message: 'The catalogue is being built. Try again in a few minutes.', status })
    await expect(promise).rejects.toBeInstanceOf(ApiError)
  })
  it('reports malformed responses', async () => {
    await expect(readResponse(new Response('not json'))).rejects.toThrow('The response could not be read. Try again.')
    await expect(readResponse(new Response('not json', { status: 503 }))).rejects.toThrow('The request could not be completed. Try again.')
  })
})
it('normalizes network IDs in URL state and keeps the declared filter through paging',()=>{
 expect(parseMarketState({network:'eip155:196'})).toEqual(parseMarketState({network:'X Layer Mainnet'}))
 const state=parseMarketState({declared:'1',offset:'2'})
 expect(state.declared).toBe(true)
 expect(new URL(servicesUrl(state),'https://example.test').searchParams.get('declared')).toBe('1')
 expect(new URL(servicesUrl(state),'https://example.test').searchParams.get('offset')).toBe('50')
 expect(parseMarketState({}).declared).toBe(false)
 expect(priceLabel({priceMin:.001,priceMax:1,currency:'USD'})).toBe('$0.001 to $1')
})
