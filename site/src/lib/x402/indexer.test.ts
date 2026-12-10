import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('./agents',()=>({agentResources:vi.fn(async()=>[])}))
vi.mock('./store',()=>({saveCatalogue:vi.fn(),readLarge:vi.fn(async()=>null),indexPath:'x402/index/'}))
vi.mock('./check',async original=>({...await original<typeof import('./check')>(),checkEndpoint:vi.fn()}))
vi.mock('@/lib/bsc/kyc',()=>({kycHolders:vi.fn(async()=>new Set())}))
vi.mock('@/lib/find/safeFetch',async()=>({boundedText:(await import('@/lib/inboxStore')).boundedText}))
import { batchOrder, crawl, reindex, runBatch } from './indexer'
import { buildCatalogue, parseResource, type Resource } from './catalogue'
import { saveCatalogue } from './store'
import type { PaidEndpoint, VerifyAnswer } from './types'
const fetchMock=vi.fn()
const option={network:'eip155:8453',asset:'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',amount:'10000',payTo:'0x1111111111111111111111111111111111111111',scheme:'exact'}
beforeEach(()=>{vi.clearAllMocks();vi.stubGlobal('fetch',fetchMock)})
it('retries each page twice and keeps the prior index when more than five percent fail',async()=>{
 fetchMock.mockImplementation(async(url:string)=>url.includes('offset=0')?Response.json({items:[{resource:'https://example.com',accepts:[option]}],pagination:{limit:1000,offset:0,total:2000}}):new Response('',{status:503}))
 await expect(reindex()).rejects.toThrow('previous catalogue was kept');expect(saveCatalogue).not.toHaveBeenCalled();expect(fetchMock).toHaveBeenCalledTimes(4)
})
it('crawls several pages and reports tolerated failures without inventing rows',async()=>{
 fetchMock.mockImplementation(async(url:string)=>{const offset=Number(new URL(url).searchParams.get('offset'));return offset===1000?new Response('',{status:503}):Response.json({items:[{resource:`https://example.com/${offset}`,accepts:[option]}],pagination:{limit:1000,offset,total:20000}})})
 const result=await crawl();expect(result.pages).toBe(20);expect(result.failed).toBe(1);expect(result.resources).toHaveLength(19)
})
it('checks Agent Corps, BNB and reported use breadth first, capped at 2000',async()=>{
 const rows=await Promise.all(['one','two','three'].map((host,i)=>parseResource({resource:`https://${host}.example`,accepts:[option],quality:{l30DaysTotalCalls:10-i}}))) as Resource[]
 rows[1].source='bsc';rows[1].agentId='1';rows[2].endpoint.options[0].network='eip155:56'
 const c=buildCatalogue(rows);expect(batchOrder(c).map(e=>e.url)).toEqual(['https://two.example/','https://three.example/','https://one.example/'])
 const id=c.services[0].id;c.endpoints[id]=Array.from({length:2200},(_,i)=>({...rows[2].endpoint,id:String(i)}));expect(batchOrder(c)).toHaveLength(2000)
})
it('runs sixteen at a time, at most two per host, and stops before the deadline',async()=>{
 const rows=await Promise.all(Array.from({length:24},(_,i)=>parseResource({resource:`https://host${i%8}.example/${i}`,accepts:[option]}))) as Resource[]
 for(const [i,row] of rows.entries()){row.source='bsc';row.agentId=String(i);row.endpoint.options[0].network='eip155:56'}
 const c=buildCatalogue(rows);let active=0,max=0;const hosts=new Map<string,number>()
 const check=async(e:PaidEndpoint):Promise<VerifyAnswer>=>{
  const host=new URL(e.url).host;active++;max=Math.max(max,active);hosts.set(host,(hosts.get(host)??0)+1);expect(hosts.get(host)).toBeLessThanOrEqual(2)
  await new Promise(r=>setTimeout(r,5));active--;hosts.set(host,hosts.get(host)!-1)
  return {url:e.url,method:e.method,raw:null,verification:{status:'verified',checkedAt:new Date().toISOString()}}
 }
 expect(await runBatch(c,Date.now()+60000,check)).toBe(24);expect(max).toBe(16);expect(c.meta.stats.verified).toBe(24)
 expect(await runBatch(c,Date.now()+1000,check)).toBe(0)
})

it('compares a shared endpoint separately for each listing and fills a declared Agent Corp price',async()=>{
 const listed=(await parseResource({resource:'https://same.example/api',accepts:[option]}))!
 const corp:Resource={...structuredClone(listed),source:'bsc',agentId:'7'};corp.endpoint.options=[];corp.endpoint.price=null
 const c=buildCatalogue([listed,corp]), actual={...listed.endpoint.options[0],amountRaw:'20000',amount:'0.02'}
 await runBatch(c,Date.now()+60000,async e=>({url:e.url,method:e.method,raw:null,verification:{status:'verified',options:[actual],checkedAt:new Date().toISOString()}}))
 const bazaar=c.services.find(s=>s.source==='bazaar')!, agent=c.services.find(s=>s.source==='bsc')!
 expect(c.endpoints[bazaar.id][0].verification.status).toBe('changed')
 expect(c.endpoints[agent.id][0].verification.status).toBe('verified');expect(agent.priceMin).toBe(0.02)
})
it('saves an authorized build before and after the checking phase',async()=>{
 vi.stubEnv('X402_CHECKS','off')
 fetchMock.mockImplementation(async()=>Response.json({items:[{resource:'https://example.com',accepts:[option]}],pagination:{limit:1000,offset:0,total:1}}))
 const result=await reindex();expect(result).toMatchObject({services:1,endpoints:1,checked:0,failedPages:0});expect(saveCatalogue).toHaveBeenCalledTimes(2)
 vi.unstubAllEnvs()
})
it('moves past checks younger than 24 hours and checks every service before second endpoints',async()=>{
 const rows=await Promise.all(['a','b','c'].flatMap(host=>[0,1].map(i=>parseResource({resource:`https://${host}.example/${i}`,accepts:[option],quality:{l30DaysTotalCalls:100-i}})))) as Resource[]
 const c=buildCatalogue(rows), first=c.services[0], now=Date.now()
 c.endpoints[first.id][0].verification={status:'down',checkedAt:new Date(now-23*60*60_000).toISOString()}
 const order=batchOrder(c)
 expect(order.map(e=>new URL(e.url).pathname)).toEqual(['/0','/0','/1','/1','/1'])
 expect(order).not.toContain(c.endpoints[first.id][0])
 const completed=new Set<string>()
 await runBatch(c,now+60000,async (e,age)=>{
  expect(age).toBe(24*60*60_000)
  if(new URL(e.url).pathname==='/1')expect(completed.size).toBeGreaterThanOrEqual(2)
  await new Promise(r=>setTimeout(r,2));completed.add(e.id)
  return {url:e.url,method:e.method,raw:null,verification:{status:'down',checkedAt:new Date().toISOString()}}
 })
 expect(batchOrder(c)).toEqual([])
 c.endpoints[first.id][0].verification.checkedAt=new Date(now-24*60*60_000).toISOString()
 expect(batchOrder(c).map(e=>e.id)).toEqual([c.endpoints[first.id][0].id])
})
it('schedules reindex every six hours',async()=>{
 const {readFile}=await import('node:fs/promises')
 expect(JSON.parse(await readFile(new URL('../../../vercel.json',import.meta.url),'utf8')).crons).toContainEqual({path:'/api/x402/reindex',schedule:'17 */6 * * *'})
})
