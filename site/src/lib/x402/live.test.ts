import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { buildCatalogue, parseResource, type Resource } from './catalogue'
import { discoveryPage } from './indexer'
it.skipIf(process.env.X402_LIVE !== '1')('parses one real official discovery page',async()=>{
 const page=await discoveryPage(0,Date.now()+30000)
 const rows=await Promise.all(page.items.map(parseResource));expect(page.total).toBeGreaterThan(0);expect(rows.filter(Boolean).length).toBeGreaterThan(0)
},60000)
it.skipIf(!process.env.X402_MEASURE_FILE)('measures a locally saved official crawl without writing Blob',async()=>{
 const items=JSON.parse(await readFile(process.env.X402_MEASURE_FILE!,'utf8')) as unknown[]
 const resources:Resource[]=[]
 for(let i=0;i<items.length;i+=100){for(const row of await Promise.all(items.slice(i,i+100).map(parseResource)))if(row)resources.push(row)}
 const c=buildCatalogue(resources)
 console.log(JSON.stringify({services:c.services.length,endpoints:c.meta.stats.endpoints,retained:Object.values(c.endpoints).reduce((n,e)=>n+e.length,0),servicesBytes:Buffer.byteLength(JSON.stringify(c.services)),bnbResources:resources.filter(r=>r.endpoint.options.some(o=>o.network==='eip155:56')).length,bnbAssets:[...new Map(resources.flatMap(r=>r.endpoint.options.filter(o=>o.network==='eip155:56')).map(o=>[o.asset.toLowerCase(),{asset:o.asset,symbol:o.symbol,decimals:o.decimals}])).values()]}))
 expect(c.services.length).toBeGreaterThan(0)
},120000)
it.skipIf(process.env.X402_AUDIT !== '1')('audits official categories, networks and duplicate demands without writing Blob',async()=>{
 const { writeFile } = await import('node:fs/promises')
 const path = process.env.X402_AUDIT_FILE
 let items: Record<string,unknown>[]
 if(path) items=JSON.parse(await readFile(path,'utf8'))
 else {
  const first=await discoveryPage(0,Date.now()+150000);items=first.items as Record<string,unknown>[]
  const offsets=Array.from({length:Math.ceil(first.total/1000)-1},(_,i)=>(i+1)*1000)
  for(let i=0;i<offsets.length;i+=4){for(const page of await Promise.all(offsets.slice(i,i+4).map(offset=>discoveryPage(offset,Date.now()+30000))))items.push(...page.items as Record<string,unknown>[])}
  if(process.env.X402_AUDIT_SAVE)await writeFile(process.env.X402_AUDIT_SAVE,JSON.stringify(items))
 }
 const resources:Resource[]=[]
 for(let i=0;i<items.length;i+=100){for(const row of await Promise.all(items.slice(i,i+100).map(parseResource)))if(row)resources.push(row)}
 const c=buildCatalogue(resources)
 console.log('CATEGORY COUNTS',JSON.stringify(c.meta.facets.categories))
 for(const category of Object.keys(c.meta.facets.categories)) console.log('CATEGORY SAMPLE',category,JSON.stringify(c.services.filter(s=>s.category===category).sort((a,b)=>b.endpointCount-a.endpointCount).slice(0,20).map(s=>({name:s.name,domain:s.domain,endpoints:s.endpointCount,description:s.description,tags:s.tags}))))
 console.log('NETWORK IDS',JSON.stringify([...new Set(resources.flatMap(r=>r.endpoint.options.map(o=>o.network)))].sort()))
 const duplicate=items.find(r=>Array.isArray(r.accepts)&&r.accepts.length>1&&r.accepts.some((o:Record<string,unknown>,i:number,a:Record<string,unknown>[])=>o.network==='eip155:56'&&a.slice(0,i).some(p=>p.network===o.network&&p.asset===o.asset&&(p.amount??p.maxAmountRequired)===(o.amount??o.maxAmountRequired))))
 if(duplicate)console.log('DUPLICATE RAW ACCEPTS',JSON.stringify({resource:duplicate.resource,accepts:duplicate.accepts}))
 expect(c.services.length).toBeGreaterThan(0)
},180000)
