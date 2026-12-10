import { renderToStaticMarkup as render } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PaidEndpoint, PaidService, PayOption, ServiceAnswer, ServicesAnswer, Verification, VerifyAnswer } from '@/lib/x402/types'
import { Catalogue, EmptyResults, Filters, ServiceRow, StatTiles } from './Catalogue'
import { CheckResult, EndpointCheck } from './EndpointCheck'
import { DetailContent, EndpointCard, Payees, ServiceDetail } from './ServiceDetail'
import { ServiceImage } from './Shared'
import { MarketSwitch } from './MarketSwitch'
import { parseMarketState } from './helpers'
import { useRemote } from './useRemote'

vi.mock('./useRemote', () => ({ useRemote: vi.fn(), readResponse: vi.fn(), errorMessage: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
const remote = vi.mocked(useRemote)
beforeEach(() => remote.mockReturnValue({ retry: vi.fn() }))
const option: PayOption = { network: 'eip155:56', networkName: 'BNB Chain', asset: '0xasset', symbol: 'USDC', decimals: 6, amountRaw: '4000', amount: '0.004', payTo: '0x1234567890abcdef1234567890abcdef12345678', scheme: 'exact' }
const service: PaidService = { id: 'bazaar:search', source: 'bazaar', confirmed: true, name: 'Public Search', domain: 'api.example.test', description: 'Search public documents.', image: '', category: 'Search', tags: ['web', 'documents'], networks: ['eip155:56'], endpointCount: 8, priceMin: .004, priceMax: .004, currency: 'USD', calls30d: 1641, verified: 1, checked: 1, lastChecked: '2026-12-10T12:00:00Z', acceptsBnb: true, payToKyc: true, agentId: null }
const endpoint: PaidEndpoint = { id: 'search-endpoint', url: 'https://api.example.test/search', method: 'POST', description: 'Search with a query.', options: [option], price: .004, params: [{ name: 'query', in: 'body', type: 'string', required: true, description: 'Words to find.', example: '<script>evil()</script>' }, { name: 'count', in: 'query', type: 'number', required: false, description: 'Results to return.', example: 10 }], lastUpdated: null, usage: { calls30d: 1641, payers30d: 12 }, verification: { status: 'verified', checkedAt: '2026-12-10T12:00:00Z', latencyMs: 82, options: [option] } }
const detail: ServiceAnswer = { service, endpoints: [endpoint], endpointsShown: 1, payTo: [{ address: option.payTo, networks: ['eip155:56'], kyc: true, name: 'search', agentId: '42' }] }
const stats: ServicesAnswer['stats'] = { services: 24, endpoints: 81, verified: 12, acceptBnb: 3, agentCorps: 2, agentCorpsConfirmed: 1, agentCorpsDeclared: 1, indexedAt: '2026-12-10T12:00:00Z' }
const statuses: [Verification['status'], string][] = [['verified', '✓ Verified live'], ['changed', 'Price changed'], ['no-payment-asked', 'Answered without asking for payment'], ['down', 'Did not answer'], ['unchecked', 'Not checked']]

describe('catalogue', () => {
  it('renders a discovery row with prices, counts and the detail link', () => {
    const html = render(<table><tbody><ServiceRow service={service} rank={26} /></tbody></table>)
    for (const text of ['Public Search', 'api.example.test', 'Search', '$0.004', 'BNB Chain', '1,641 calls in 30 days', '✓ Verified live', 'KYC wallet', '/marketplace2/bazaar%3Asearch', '>26<']) expect(html).toContain(text)
    expect(html).not.toContain('Agent Corporation')
  })
  it('marks an Agent Corporation and preserves absent values', () => {
    const html = render(<table><tbody><ServiceRow service={{ ...service, source: 'bsc', agentId: '42', priceMin: null, calls30d: null, lastChecked: null, verified: 0, payToKyc: false }} rank={1} /></tbody></table>)
    for (const text of ['Agent Corporation', 'Price not readable', 'Not checked', '—']) expect(html).toContain(text)
    expect(html).not.toContain('✓ Verified live')
    expect(html).not.toContain('KYC wallet')
  })
  it('renders API stats, date and null placeholders', () => {
    const html = render(<StatTiles stats={stats} />)
    for (const text of ['Services listed', 'Endpoints priced', 'Endpoints verified live', 'Accept payment on BNB Chain', '>24<', '>81<', '>12<', '>3<', 'Catalogue read', 'dateTime=']) expect(html).toContain(text)
    const unknown = render(<StatTiles stats={{ services: null, endpoints: null, verified: null, acceptBnb: null, agentCorps: null, agentCorpsConfirmed: null, agentCorpsDeclared: null, indexedAt: null }} />)
    expect(unknown.match(/—/g)).toHaveLength(7)
  })
  it('announces loading and serves a native GET search form', () => {
    const html = render(<Catalogue state={parseMarketState({ network: 'eip155:56', source: 'bazaar', q: 'search' })} />)
    for (const text of ['PAY PER CALL', 'Paid services', 'role="status"', 'aria-busy="true"', 'method="get"', 'action="/marketplace2"', 'aria-label="Search paid services"', 'name="q"', 'name="network"', 'name="source"', 'No account and no API key.', 'No payment, plan or sponsorship changes the order.', 'What the marks mean', 'How paying works', 'Open Agent is not affiliated']) expect(html).toContain(text)
    expect(html.match(/class="[^"]*skeleton[^"]*"/g)).toHaveLength(3)
  })
  it('renders empty results and service counts', () => {
    expect(render(<EmptyResults />)).toContain('No paid service matched. Try fewer words or clear a filter.')
    remote.mockReturnValue({ retry: vi.fn(), data: { total: 0, services: [], facets: { categories: {}, networks: {} }, stats } })
    expect(render(<Catalogue state={parseMarketState({})} />)).toContain('0 services')
  })
  it.each([503, 429])('shows HTTP %s sentences exactly with retry', status => {
    const error = status === 503 ? 'The catalogue is being built. Try again in a few minutes.' : 'Too many checks. Try again later.'
    remote.mockReturnValue({ retry: vi.fn(), error, status })
    const html = render(<Catalogue state={parseMarketState({})} />)
    expect(html).toContain(error)
    expect(html).toContain('role="alert"')
    expect(html).toContain('Try again')
  })
  it('uses facet counts, BNB first, accessible toggles and all sorts', () => {
    const html = render(<Filters state={parseMarketState({ verified: '1', kyc: '1', bnb: '1', source: 'bsc' })} facets={{ categories: { Data: 5, Search: 8 }, networks: { Base: 7, 'BNB Chain': 2 } }} onChange={() => {}} />)
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(4)
    expect(html).toContain('Data (5)')
    expect(html.indexOf('BNB Chain (2)')).toBeLessThan(html.indexOf('Base (7)'))
    for (const label of ['Featured', 'Price: low to high', 'Price: high to low', 'Most used', 'Recently checked']) expect(html).toContain(label)
  })
  it('keeps the full catalogue pageable beyond the shared registry cap', () => {
    remote.mockReturnValue({ retry: vi.fn(), data: { total: 1500, services: [service], facets: { categories: {}, networks: {} }, stats } })
    const html = render(<Catalogue state={parseMarketState({ offset: '40' })} />)
    expect(html).toContain('1,500 services')
    expect(html).toContain('max="60"')
    expect(html).not.toContain('first 1,000 shown')
    expect(html).toContain('>60</button>')
  })
  it('marks the current marketplace switch link', () => {
    for (const current of ['marketplace', 'marketplace2'] as const) {
      const html = render(<MarketSwitch current={current} />)
      expect(html.match(/aria-current="page"/g)).toHaveLength(1)
      expect(html).toContain(`href="/${current}"`)
    }
  })
})

describe('unpaid checks', () => {
  it('offers only GET and POST with a required endpoint URL', () => {
    const html = render(<EndpointCheck />)
    for (const text of ['id="check"', 'type="url"', 'required=""', 'GET', 'POST', '>Check<']) expect(html).toContain(text)
  })
  it.each(statuses)('renders %s, its options and a closed raw demand', (status, label) => {
    const answer: VerifyAnswer = { url: endpoint.url, method: 'POST', verification: { ...endpoint.verification, status }, raw: '<script>alert(1)</script>' }
    const html = render(<CheckResult answer={answer} />)
    for (const text of [label, '82 ms', '0.004 USDC', 'BNB Chain', option.payTo, 'Copy', 'Raw payment demand', '&lt;script&gt;', 'role="status"']) expect(html).toContain(text)
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<details open')
    expect(html.includes('It asks now:')).toBe(status === 'changed')
  })
  it('handles absent options, raw and unknown token decimals', () => {
    const html = render(<CheckResult answer={{ url: endpoint.url, method: 'GET', verification: { status: 'unchecked' }, raw: null }} />)
    expect(html).toContain('No readable payment options.')
    expect(html).toContain('No payment demand returned.')
    const unknown = render(<CheckResult answer={{ url: endpoint.url, method: 'GET', verification: { status: 'verified', options: [{ ...option, amount: null, symbol: null, decimals: null }] }, raw: '' }} />)
    expect(unknown).toContain('Price not readable')
    expect(unknown).toContain('4000 raw units')
    expect(unknown).toContain('0xasset')
  })
})

describe('service detail', () => {
  it.each([[true, 'Holds a Binance KYC token'], [false, 'No Binance KYC token'], [null, 'Not checked']] as const)('renders KYC %s with identity and trust-check links', (kyc, label) => {
    const html = render(<Payees payTo={[{ ...detail.payTo[0], kyc }]} />)
    for (const text of ['Who gets paid', option.payTo, 'BNB Chain', label, 'search.ai', '/name/search', 'Agent Corporation #42', '/agent/42', '/check?q=', 'Run the full trust check']) expect(html).toContain(text)
  })
  it('accepts a payee name with the API suffix already attached', () => {
    const html = render(<Payees payTo={[{ ...detail.payTo[0], name: 'search.ai' }]} />)
    expect(html).toContain('href="/name/search"')
    expect(html).toContain('search.ai</a>')
    expect(html).not.toContain('search.ai.ai')
  })
  it.each(statuses)('renders an endpoint for %s with parameters and unpaid curl', (status, label) => {
    const html = render(<EndpointCard endpoint={{ ...endpoint, verification: { ...endpoint.verification, status } }} serviceId={service.id} />)
    for (const text of ['POST', '/search', endpoint.url, 'Search with a query.', '0.004 USDC', '1,641 calls and 12 payers in 30 days', label, 'Check now', 'Parameters', 'query', 'body', 'Required', 'Optional', 'Words to find.', 'Example', '&lt;script&gt;', 'Try the unpaid call', 'curl -i -X', '--data', 'Without payment it answers 402 with the price.']) expect(html).toContain(text)
    expect(html.includes('It asks now:')).toBe(status === 'changed')
    expect(html).not.toContain('<details open')
    expect(html).not.toContain('<script>')
  })
  it('renders discovery provenance, limited endpoint count and external-link protections', () => {
    const html = render(<DetailContent data={detail} />)
    for (const text of ['From the x402 discovery list · not an Agent Corporation', 'Showing the 1 most used of 8.', 'Endpoints', 'Who gets paid', 'Search public documents.', 'target="_blank"', 'rel="noreferrer nofollow"', 'documents']) expect(html).toContain(text)
    expect(html).not.toContain('Contract this agent')
  })
  it('links an Agent Corporation and its contract action', () => {
    const html = render(<DetailContent data={{ ...detail, service: { ...service, source: 'bsc', agentId: '42', endpointCount: 1 } }} />)
    for (const text of ['/contract?agent=42', '/agent/42', 'Contract this agent', '1 of 1 endpoints']) expect(html).toContain(text)
  })
  it('shows the required 404 and link back', () => {
    remote.mockReturnValue({ retry: vi.fn(), status: 404, error: 'Missing.' })
    const html = render(<ServiceDetail id="missing" />)
    expect(html).toContain('This service is not in the catalogue.')
    expect(html).toContain('href="/marketplace2"')
    expect(html).not.toContain('Try again')
  })
  it('handles missing payees and parameters without inventing values', () => {
    expect(render(<Payees payTo={[]} />)).toContain('No pay-to wallet is listed.')
    const html = render(<EndpointCard endpoint={{ ...endpoint, params: [], usage: { calls30d: null, payers30d: null } }} serviceId={service.id} />)
    expect(html).toContain('No parameters are listed.')
    expect(html).toContain('Reported use: —')
  })
})

describe('untrusted catalogue media', () => {
  it('only renders HTTPS images with no-referrer and lazy loading', () => {
    const html = render(<ServiceImage name="Search" image="https://images.test/avatar.png" />)
    for (const text of ['referrerPolicy="no-referrer"', 'loading="lazy"', 'alt=""']) expect(html).toContain(text)
    for (const image of ['http://images.test/avatar.png', 'data:image/svg+xml,bad', 'javascript:evil()', '']) expect(render(<ServiceImage name="Search" image={image} />)).not.toContain('<img')
  })
  it('escapes service names, descriptions and URLs', () => {
    const html = render(<DetailContent data={{ ...detail, service: { ...service, name: '<script>bad()</script>', description: '<img src=x onerror=bad()>', domain: 'javascript:alert(1)' } }} />)
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('href="javascript:')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('&lt;img')
  })
})
it('shows declared rows, the stat breakdown and the prices legend',()=>{
 const html=render(<table><tbody><ServiceRow service={{...service,source:'bsc',confirmed:false,priceMin:null,priceMax:null}} rank={1}/></tbody></table>)
 expect(html).toContain('Declares x402 · not confirmed');expect(html).not.toContain('Price not readable')
 expect(render(<StatTiles stats={stats}/>)).toContain('1 Agent Corporations with a confirmed price · 1 declare x402 without one.')
 const catalogue=render(<Catalogue state={parseMarketState({declared:'1'})}/>)
 expect(catalogue).toContain('Declared, not confirmed')
 expect(catalogue).toContain('An Agent Corporation whose registration says it takes x402 payments, but no endpoint answered with a payment demand when Open Agent asked.')
 expect(catalogue).toContain('Prices are per call in US-dollar stablecoins, as asked by the service.')
})
it('places the three selects before the chips and prints the supplied server rule',()=>{
 const html=render(<Filters state={parseMarketState({declared:'1'})} rankingRule="Server ranking rule." onChange={()=>{}} />)
 expect(html.match(/<select/g)).toHaveLength(3)
 expect(html.lastIndexOf('</select>')).toBeLessThan(html.indexOf('aria-pressed='))
 expect(html).toContain('aria-pressed="true">Declared, not confirmed')
 expect(html).toContain('Featured order: Server ranking rule.')
})
it('keeps separate token rows and displays each transfer note',()=>{
 const html=render(<EndpointCard endpoint={{...endpoint,options:[{...option,note:'Transfer: Permit2'},{...option,note:'Transfer: EIP-3009'},{...option,symbol:'USDT',asset:'other-token'}]}} serviceId={service.id}/>)
 expect(html).toContain('Transfer: Permit2');expect(html).toContain('Transfer: EIP-3009')
 expect(html.match(/0.004 USDC/g)).toHaveLength(2);expect(html).toContain('0.004 USDT')
})
