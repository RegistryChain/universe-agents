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
