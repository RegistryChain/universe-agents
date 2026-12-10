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
it.each([['airfare hotels','Travel'],['defi trading','Trading'],['file storage ipfs','Storage'],['twitter social','Social'],['video image','Media'],['embedding inference','Inference'],['search crawl','Search'],['RPC hosting','Infra'],['weather statistics','Data'],['novel thing','Other']])('categorizes %s', (v,expected) => expect(categoryOf(v)).toBe(expected))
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
  expect(sortServices([{...rows[0],source:'bazaar',verified:9},{...rows[1],source:'bsc',verified:0}],'featured')[0].id).toBe('a')
  expect(RANKING_RULE).toContain('No payment, plan or sponsorship changes the order.')
})
it('keeps one stable Agent Corp identity across API hosts and rejects social and code links', () => {
 const blocked=['t.me','telegram.org','discord.com','discord.gg','x.com','twitter.com','github.com','linkedin.com','youtube.com','medium.com','facebook.com','instagram.com','reddit.com']
 const metadata={x402Support:true,description:'An API',services:[...['x402','mCp','A2A','API','Web'].map((name,i)=>({name,endpoint:`https://host${i}.example/api`})),...blocked.flatMap(host=>[{name:'api',endpoint:`https://${host}/a`},{name:'x402',endpoint:`https://sub.${host}/a`}]),{name:'email',endpoint:'https://mail.example'},{name:'api',endpoint:'http://bad.example'}]}
 const resources=parseAgent({erc8004__agentId:'42',name:'Agent',erc8004__snapshot:{metadata}})
 expect(resources).toHaveLength(5)
 const c=buildCatalogue(resources)
 expect(c.services).toHaveLength(1);expect(c.services[0]).toMatchObject({confirmed:false,endpointCount:5})
 expect(buildCatalogue(resources.slice(1)).services[0].id).toBe(c.services[0].id)
 expect(c.meta.stats).toMatchObject({agentCorps:1,agentCorpsConfirmed:0,agentCorpsDeclared:1})
})
it('confirms computed prices and live demands even when the token is unknown', async()=>{
 const known=(await parseResource(item()))!, unknown=(await parseResource({...item('https://unknown.example'),accepts:[{...option,asset:'0x2222222222222222222222222222222222222222'}]}))!
 known.source='bsc';known.agentId='1';unknown.source='bsc';unknown.agentId='2'
 expect(buildCatalogue([known,unknown]).services.map(s=>s.confirmed)).toEqual([true,false])
 unknown.endpoint.verification={status:'verified',options:unknown.endpoint.options}
 const c=buildCatalogue([known,unknown]);expect(c.services.map(s=>s.confirmed)).toEqual([true,true]);expect(c.services[1].priceMin).toBeNull()
 expect(c.meta.stats).toMatchObject({agentCorps:2,agentCorpsConfirmed:2,agentCorpsDeclared:0})
})
it('ranks all verified tiers ahead of unverified services and uses calls for every unverified tier',async()=>{
 const base=buildCatalogue([(await parseResource(item()))!]).services[0]
 const rows=[{...base,id:'unverified-corp',source:'bsc' as const,calls30d:2},{...base,id:'unverified-bnb',acceptsBnb:true,calls30d:3},{...base,id:'unverified-other',calls30d:4},{...base,id:'verified-other',verified:1,calls30d:100},{...base,id:'verified-bnb',verified:1,acceptsBnb:true,calls30d:20},{...base,id:'verified-corp',source:'bsc' as const,verified:1,calls30d:1}]
 expect(sortServices(rows,'featured').map(s=>s.id)).toEqual(['verified-corp','verified-bnb','verified-other','unverified-other','unverified-bnb','unverified-corp'])
})
it('uses distinct whole keywords in service prose or a keyword in its own tags',async()=>{
 expect(categoryOf('Search search SEARCH')).toBe('Other')
 expect(categoryOf('Researching models and preflight booking token price wallet')).toBe('Other')
 expect(categoryOf('Hotelier flightless tokenization')).toBe('Other')
 expect(categoryOf('Wallet analytics')).toBe('Data')
 expect(categoryOf('Nansen',['analytics'])).toBe('Data')
 expect(categoryOf('A service',['web-scraping'])).toBe('Search')
 const row=(await parseResource({...item('https://hotel.example/flights'),serviceName:'Generic',description:'A tool',tags:[]}))!
 expect(buildCatalogue([row]).services[0].category).toBe('Other')
})
it('deduplicates buyer-identical options but keeps transfer methods, schemes, signing details and tokens distinct',async()=>{
 const accepts=[option,{...option,extra:{acceptId:'duplicate'}},{...option,extra:{assetTransferMethod:'permit2-exact'}},{...option,extra:{assetTransferMethod:'eip3009'}},{...option,scheme:'upto'},{...option,extra:{name:'GatewayWalletBatched',version:'1'}},{...option,extra:{name:'USD Coin',version:'2'}}]
 const options=await payOptions(accepts)
 expect(options).toHaveLength(6)
 expect(options.some(o=>o.note==='Transfer: Permit2')).toBe(true)
 expect(options.some(o=>o.note==='Transfer: EIP-3009')).toBe(true)
 expect(options.some(o=>o.note==='Scheme: upto')).toBe(true)
 expect(options.some(o=>o.note==='Gateway wallet')).toBe(true)
 const bnb=await payOptions([{...option,network:'eip155:56',asset:'0x55d398326f99059fF775485246999027B3197955'},{...option,network:'eip155:56',asset:'0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d'}])
 expect(bnb).toHaveLength(2)
})
it('exposes network display names in service rows and facets',async()=>{
 const c=buildCatalogue([(await parseResource({...item(),accepts:[{...option,network:'eip155:196'},{...option,network:'eip155:42220'}]}))!])
 expect(c.services[0].networks).toEqual(['X Layer Mainnet','Celo Mainnet'])
 expect(c.meta.facets.networks).toEqual({'X Layer Mainnet':1,'Celo Mainnet':1})
})
it('retains declarations with no API endpoints and does not group their operators together',()=>{
 const declarations=['1','2','3'].flatMap(agentId=>parseAgent({erc8004__agentId:agentId,name:`Agent ${agentId}`,erc8004__snapshot:{metadata:{x402Support:true,services:[{name:'web',endpoint:'https://t.me/agent'}]}}}))
 const c=buildCatalogue(declarations)
 expect(c.services).toHaveLength(3)
 expect(c.services.every(s=>!s.confirmed && s.endpointCount===0 && s.domain==='')).toBe(true)
 expect(Object.values(c.endpoints)).toEqual([[],[],[]])
 expect(new Set(operators(c.services).values()).size).toBe(3)
})
