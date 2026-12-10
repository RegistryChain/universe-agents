import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('./store', () => ({loadIndex:vi.fn(),loadEndpoints:vi.fn()}))
vi.mock('./check', () => ({checkEndpoint:vi.fn(),verifyEndpoint:vi.fn(),withStoredCheck:vi.fn(async e=>e)}))
vi.mock('./indexer', () => ({reindex:vi.fn(async()=>({services:3}))}))
vi.mock('@/lib/directory/names', () => ({namesOf:vi.fn(async()=>({}))}))
vi.mock('@/lib/bsc/kyc', () => ({kycHolders:vi.fn(async()=>new Set())}))
vi.mock('@/lib/bsc/config', () => ({client:{readContract:vi.fn()},CONTRACT:'0x2222222222222222222222222222222222222222'}))
vi.mock('@/lib/find/safeFetch', async () => ({ boundedText:(await import('@/lib/inboxStore')).boundedText,checkUrl:vi.fn(async url=>{ if (url.includes('127.0.0.1')||url.includes('private')) throw new Error('private'); return new URL(url) }) }))
import { GET as list } from '@/app/api/x402/services/route'
import { GET as detail } from '@/app/api/x402/services/[id]/route'
import { POST as verify } from '@/app/api/x402/verify/route'
import { POST as check } from '@/app/api/x402/check/route'
import { GET as reindexGet, POST as reindexPost } from '@/app/api/x402/reindex/route'
import { loadEndpoints, loadIndex } from './store'
import { checkEndpoint, verifyEndpoint, withStoredCheck } from './check'
import { reindex } from './indexer'
import { CatalogueError } from './shared'
import { queryServices } from './api'
import { namesOf } from '@/lib/directory/names'
import { kycHolders } from '@/lib/bsc/kyc'
import { client } from '@/lib/bsc/config'
import type { IndexedService } from './catalogue'
import type { PaidEndpoint, ServicesAnswer } from './types'
let visitor=0
const request=(query='',body?:unknown,headers:Record<string,string>={'x-forwarded-for':`x402-${visitor++}`})=>new Request(`https://openagent.ing/api/x402/services${query}`,{headers,...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
const id='a'.repeat(64), eid='b'.repeat(64), wallet='0x1111111111111111111111111111111111111111'
const base: IndexedService = {id,source:'bazaar',confirmed:true,name:'First',domain:'first.example',description:'Data APIs',image:'',category:'Data',tags:['weather'],networks:['Base'],endpointCount:1,priceMin:0.01,priceMax:0.02,currency:'USD',calls30d:90,verified:0,checked:0,lastChecked:null,acceptsBnb:false,payToKyc:false,agentId:null,words:['rainfall'],wallets:[wallet]}
const rows: IndexedService[]=[base,{...base,id:'c'.repeat(64),source:'bsc',name:'Second',domain:'second.example',category:'Search',networks:['BNB Chain'],acceptsBnb:true,payToKyc:true,agentId:'2',verified:1,checked:1,lastChecked:'2026-12-10T00:00:00Z',priceMin:0.03,priceMax:0.05,calls30d:30,wallets:[]},{...base,id:'d'.repeat(64),name:'Third',domain:'third.example',networks:['BNB Chain'],acceptsBnb:true,verified:1,priceMin:null,priceMax:null,calls30d:200,wallets:[]}]
const stats:ServicesAnswer['stats']={services:3,endpoints:3,verified:2,acceptBnb:2,agentCorps:1,agentCorpsConfirmed:1,agentCorpsDeclared:0,indexedAt:'2026-12-10'}
const endpoint:PaidEndpoint={id:eid,url:'https://registered.example/api',method:'GET',description:'',options:[{network:'eip155:8453',networkName:'Base',asset:'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',symbol:'USDC',decimals:6,amountRaw:'10000',amount:'0.01',payTo:wallet,scheme:'exact'}],price:0.01,params:[],lastUpdated:null,usage:{calls30d:90,payers30d:5},verification:{status:'unchecked'}}
beforeEach(()=>{
  vi.clearAllMocks(); vi.stubEnv('X402_CHECKS','on'); vi.stubEnv('CRON_SECRET','test-secret')
  vi.mocked(loadIndex).mockResolvedValue({services:rows,meta:{stats,indexedAt:'2026-12-10',facets:{categories:{},networks:{}},kyc:[]}})
  vi.mocked(loadEndpoints).mockResolvedValue([endpoint]); vi.mocked(checkEndpoint).mockResolvedValue({url:endpoint.url,method:'GET',verification:{status:'verified'},raw:null})
  vi.mocked(verifyEndpoint).mockResolvedValue({url:'https://seller.example',method:'GET',verification:{status:'verified'},raw:null})
  vi.mocked(withStoredCheck).mockImplementation(async e=>e)
})
it.each([['q=rainfall',3],['q=second',1],['category=Search',1],['network=eip155:56',2],['verified=1',2],['kyc=1',1],['bnb=1',2],['source=bsc',1],['source=bazaar',2],['q=absent',0]])('filters %s',async(query,total)=>{
 const response=await list(request(`?${query}`)); expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('no-store'); expect((await response.json()).total).toBe(total)
})
it.each([['featured',['Second','Third','First']],['price-asc',['First','Second','Third']],['price-desc',['Second','First','Third']],['used',['Third','First','Second']],['checked',['Second','First','Third']]])('sorts %s', (sort,expected)=>{
 expect(queryServices(rows,stats,new URLSearchParams({sort})).services.map(s=>s.name)).toEqual(expected)
})
it('counts facets before their own filter and pages without internal ranking fields',async()=>{
 const response=await list(request('?category=Search&network=eip155:56')); const body=await response.json()
 expect(body.facets).toEqual({categories:{Search:1,Data:1},networks:{'BNB Chain':1}})
 const page=queryServices(rows,stats,new URLSearchParams('sort=used&offset=1&limit=1'))
 expect(page.total).toBe(3);expect(page.services.map(s=>s.name)).toEqual(['First']);expect(page.services[0]).not.toHaveProperty('words');expect(page.services[0]).not.toHaveProperty('wallets')
})
it.each(['limit=0','limit=101','limit=2.3','offset=-1','source=wrong','category=Fake','sort=wrong','verified=yes'])('rejects %s',async(query)=>expect((await list(request(`?${query}`))).status).toBe(400))
it('returns 503 before an index and 404 for an unknown service',async()=>{
 vi.mocked(loadIndex).mockRejectedValueOnce(new CatalogueError('The catalogue is being built. Try again in a few minutes.'))
 const response=await list(request());expect(response.status).toBe(503);expect(await response.json()).toEqual({error:'The catalogue is being built. Try again in a few minutes.'})
 expect((await detail(request(),{params:Promise.resolve({id:'e'.repeat(64)})})).status).toBe(404)
})
it('returns stored checks and resolves pay-to KYC, opted-in name and a linked Agent Corp on detail',async()=>{
 vi.mocked(withStoredCheck).mockResolvedValue({...endpoint,verification:{status:'verified',checkedAt:'2026-12-10'}})
 vi.mocked(namesOf).mockResolvedValue({[wallet]:{handle:'agent'}});vi.mocked(kycHolders).mockResolvedValue(new Set([wallet]));vi.mocked(client.readContract).mockResolvedValue([wallet,true,12n,true] as never)
 const response=await detail(request(),{params:Promise.resolve({id})});const body=await response.json()
 expect(body).toMatchObject({endpointsShown:1,service:{verified:1},endpoints:[{verification:{status:'verified'}}],payTo:[{address:wallet,networks:['Base'],kyc:true,name:'agent.ai',agentId:'12'}]})
})
it('verify resolves only a listed endpoint and rejects caller URLs',async()=>{
 expect((await verify(request('',{id,endpoint:eid,url:'https://evil.example'}))).status).toBe(400);expect(checkEndpoint).not.toHaveBeenCalled()
 expect((await verify(request('',{id,endpoint:eid}))).status).toBe(200);expect(checkEndpoint).toHaveBeenCalledWith(endpoint,6 * 60 * 60_000)
 expect((await verify(request('',{id,endpoint:'f'.repeat(64)}))).status).toBe(404)
})
it('seller check rejects private, HTTP, invalid methods and oversized input before any request',async()=>{
 for(const body of [{url:'https://127.0.0.1'},{url:'https://private.example'},{url:'http://public.example'},{url:'https://public.example',method:'CONNECT'},{url:'https://public.example',method:12},{url:'https://public.example/'+ 'x'.repeat(9000)}]) expect((await check(request('',body))).status).toBe(400)
 expect(verifyEndpoint).not.toHaveBeenCalled();expect((await check(request('',{url:'https://seller.example',method:'POST'}))).status).toBe(200)
 expect(verifyEndpoint).toHaveBeenCalledWith('https://seller.example/','POST')
})
it('kill switch disables verify and check',async()=>{
 vi.stubEnv('X402_CHECKS','off');expect((await verify(request('',{id,endpoint:eid}))).status).toBe(503);expect((await check(request('',{url:'https://seller.example'}))).status).toBe(503);expect(checkEndpoint).not.toHaveBeenCalled();expect(verifyEndpoint).not.toHaveBeenCalled()
})
it('limits shared reads to thirty and shared checks to six per visitor minute',async()=>{
 const headers={'x-forwarded-for':`limits-${visitor++}, proxy`}
 for(let i=0;i<30;i++) expect((await list(request('',undefined,headers))).status).toBe(200)
 expect((await detail(request('',undefined,{'x-forwarded-for':headers['x-forwarded-for'].split(',')[0]}),{params:Promise.resolve({id})})).status).toBe(429)
 for(let i=0;i<6;i++) expect((await verify(request('',{id,endpoint:eid},headers))).status).toBe(200)
 expect((await check(request('',{url:'https://seller.example'},headers))).status).toBe(429)
})
it('reindex GET and POST require configured exact Bearer auth',async()=>{
 expect((await reindexGet(request())).status).toBe(401);expect(reindex).not.toHaveBeenCalled()
 vi.stubEnv('CRON_SECRET','');expect((await reindexPost(request('',{}, {authorization:'Bearer '}))).status).toBe(401)
 vi.stubEnv('CRON_SECRET','test-secret');expect((await reindexGet(request('',undefined,{authorization:'Bearer test-secret'}))).status).toBe(200);expect(reindex).toHaveBeenCalledOnce()
})
it('hides declared Agent Corps by default and selects only them with declared=1',()=>{
 const declared={...rows[1],id:'declared',confirmed:false,verified:0,priceMin:null,priceMax:null}
 const all=[...rows,declared]
 expect(queryServices(all,stats,new URLSearchParams()).total).toBe(3)
 const answer=queryServices(all,stats,new URLSearchParams('declared=1'))
 expect(answer.services.map(s=>s.id)).toEqual(['declared'])
 expect(answer.rankingRule).toContain('Services with an endpoint verified live come first:')
 expect(()=>queryServices(all,stats,new URLSearchParams('declared=yes'))).toThrow('valid catalogue filters')
 for(const network of ['BNB Chain','eip155:56'])expect(queryServices(all,stats,new URLSearchParams({network})).total).toBe(2)
})
