import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('@/lib/bsc/config', () => ({ client: { readContract: vi.fn() }, USDT: '0x55d398326f99059fF775485246999027B3197955', USDC: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d' }))
vi.mock('@/lib/find/store', async () => { const { createHash } = await import('node:crypto'); return { safeId: (s: string) => createHash('sha256').update(s).digest('hex') } })
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
import { client } from '@/lib/bsc/config'
import { buildCatalogue, categoryOf, hasKyc, parseResource, type Resource } from './catalogue'
import { endpointPrice, payOptions, SOLANA } from './tokens'
import { parseAgent } from './agents'
import { diverseOrder, operators, RANKING_RULE, sortServices } from './ranking'
export const option = { network: 'eip155:8453', asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', amount: '10000', payTo: '0x1111111111111111111111111111111111111111', scheme: 'exact' }
const item = (url = 'https://api.example.com/search') => ({ resource: url, serviceName: 'Example', accepts: [option], description: 'Search documents', quality: { l30DaysTotalCalls: 12, l30DaysUniquePayers: 3 }, extensions: { bazaar: { info: { input: { method: 'POST', body: { query: 'hello' } } }, schema: { properties: { input: { properties: { body: { properties: { query: { type: 'string', description: 'Search terms' } }, required: ['query'] } } } } } } } })
beforeEach(() => { vi.mocked(client.readContract).mockImplementation(async (r) => (r.functionName === 'decimals' ? 18 : 'USDT') as never) })
it('parses v2 request schemas, example values, usage, prices and missing fields', async () => {
  const r = (await parseResource(item()))!
  expect(r.endpoint).toMatchObject({ method: 'POST', price: 0.01, usage: { calls30d: 12, payers30d: 3 }, params: [{ name: 'query', in: 'body', required: true, description: 'Search terms', example: 'hello' }] })
  expect((await parseResource({ resource: 'https://example.com/' }))?.endpoint).toMatchObject({ options: [], price: null, method: 'GET', lastUpdated: null })
  for (const resource of ['http://example.com', 'ftp://example.com', 'not-a-url', 'https://user:pass@example.com']) expect(await parseResource({resource})).toBeNull()
})
it('parses v1 amount, network aliases and legacy schema properties', async () => {
  const r = await parseResource({resource:'https://v1.example.com',accepts:[{...option,amount:undefined,maxAmountRequired:'1000000',network:'base',outputSchema:{input:{method:'GET',queryParams:{chain:{type:'string',required:true,description:'Network'}}}}}]})
  expect(r?.endpoint.price).toBe(1); expect(r?.endpoint.params[0]).toMatchObject({name:'chain',required:true,type:'string',description:'Network'})
})
it('uses six and on-chain eighteen decimals; unknown contracts and non-dollar tokens have no price', async () => {
  const six = await payOptions([option]), eighteen = await payOptions([{...option,network:'eip155:56',asset:'0x55d398326f99059fF775485246999027B3197955',amount:'10000000000000000'}])
  expect(six[0].amount).toBe('0.01'); expect(eighteen[0]).toMatchObject({ amount:'0.01', decimals:18 }); expect(endpointPrice(eighteen)).toBe(0.01); expect(endpointPrice([{...six[0],scheme:'upto'}])).toBeNull(); expect(endpointPrice([{...six[0],scheme:'long-events-stable-txhash'}])).toBeNull()
  const unknown = await payOptions([{...option,asset:'0x2222222222222222222222222222222222222222'}])
  expect(unknown[0]).toMatchObject({symbol:null,decimals:null,amount:null}); expect(endpointPrice(unknown)).toBeNull()
  const other = await payOptions([{...option,network:'eip155:56',asset:'0x2222222222222222222222222222222222222222'}]); expect(other[0].decimals).toBe(18); expect(endpointPrice(other)).toBeNull()
  const sol = await payOptions([{...option,network:SOLANA,asset:'epjfwdd5aufqssqem2qn1xzybapc8g4weggkzwytdt1v',payTo:'solana-address'}]); expect(endpointPrice(sol)).toBeNull()
  expect(await payOptions([{...option,amount:'-1'},{...option,amount:'NaN'},{...option,payTo:'bad'}])).toEqual([])
})
it('groups host resources, caps the most used endpoints, retains full counts and all wallets', async () => {
  const rows = await Promise.all(Array.from({length:305}, (_,i) => parseResource({...item(`https://api.example.com/${i}`),quality:{l30DaysTotalCalls:i},serviceName:i===0?'Different':'Example'})))
  const c = buildCatalogue(rows as Resource[]), s = c.services[0]
  expect(c.services).toHaveLength(1); expect(s).toMatchObject({name:'example.com',endpointCount:305,priceMin:0.01,priceMax:0.01})
  expect(c.endpoints[s.id]).toHaveLength(300); expect(c.endpoints[s.id][0].usage.calls30d).toBe(304); expect(s.words).toContain('documents')
  expect(hasKyc([],new Set())).toBe(false); expect(hasKyc(['a','b'],new Set(['a']))).toBe(false); expect(hasKyc(['a','b'],new Set(['a','b']))).toBe(true)
})
it.each([['flight booking','Travel'],['token swap','Trading'],['file storage','Storage'],['twitter social','Social'],['video image','Media'],['LLM inference','Inference'],['search crawl','Search'],['RPC hosting','Infra'],['weather data','Data'],['novel thing','Other']])('categorizes %s', (v,expected) => expect(categoryOf(v)).toBe(expected))
it('reads Agent Corporation declarations and drops non-HTTPS endpoints', () => {
  const record = { erc8004__agentId:'12',name:'Agent Twelve',erc8004__snapshot:{metadata:{x402Support:true,services:[{name:'api',endpoint:'https://agent.example/api'},{endpoint:'http://bad.example'}]}} }
  expect(parseAgent(record)).toHaveLength(1); expect(parseAgent(record)[0]).toMatchObject({source:'bsc',agentId:'12',endpoint:{options:[],verification:{status:'unchecked'}}})
  expect(parseAgent({...record,erc8004__snapshot:{metadata:{services:[{name:'x402',endpoint:'https://agent.example/api'}]}}})).toHaveLength(1)
})
it('uses transitive wallet operators and host fallback, deferring excess rows without losing them', async () => {
  const base = buildCatalogue([(await parseResource(item()))!]).services[0]
  const rows = ['a','b','c','d','e'].map((id,i) => ({...base,id,domain:`${id}.example.com`,wallets:i<3?['same']:i===3?['other']:[],calls30d:10-i}))
  expect(diverseOrder(rows).map(s=>s.id)).toEqual(['a','b','d','e','c'])
  const connected = [{...rows[0],wallets:['one']},{...rows[1],wallets:['two']},{...rows[2],wallets:['one','two']}]
  expect(new Set(operators(connected).values()).size).toBe(1)
  expect(sortServices([{...rows[0],source:'bazaar',verified:9},{...rows[1],source:'bsc',verified:0}],'featured')[0].id).toBe('b')
  expect(RANKING_RULE).toContain('No payment, plan or sponsorship changes the order.')
})
