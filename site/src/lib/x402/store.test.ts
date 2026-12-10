import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('@vercel/blob',()=>({get:vi.fn()}))
vi.mock('@/lib/find/store',()=>({storageToken:()=> 'test-token',writeBlob:vi.fn()}))
vi.mock('@/lib/find/safeFetch',async()=>({boundedText:(await import('@/lib/inboxStore')).boundedText}))
import { get } from '@vercel/blob'
import { writeBlob } from '@/lib/find/store'
import { clearIndexCache, loadIndex, readLarge, saveCatalogue, shard } from './store'
import type { Catalogue } from './catalogue'
const stored=(value:unknown)=>({statusCode:200,stream:new Response(JSON.stringify(value)).body})
beforeEach(()=>{vi.clearAllMocks();clearIndexCache()})
it('reads catalogue files larger than the shared 512 KB cap and rejects bad statuses',async()=>{
 vi.mocked(get).mockResolvedValueOnce(stored({data:'x'.repeat(600000)}) as never)
 expect((await readLarge<{data:string}>('x402/index/services.json'))?.data.length).toBe(600000)
 vi.mocked(get).mockResolvedValueOnce({statusCode:500} as never);await expect(readLarge('x')).rejects.toThrow('could not be read')
})
it('keeps services and metadata in memory for ten minutes, then reloads',async()=>{
 const now=Date.now();const clock=vi.spyOn(Date,'now').mockReturnValue(now)
 vi.mocked(get).mockImplementation(async path=>stored(String(path).endsWith('services.json')?[]:{indexedAt:'now'}) as never)
 await loadIndex();await loadIndex();expect(get).toHaveBeenCalledTimes(2)
 clock.mockReturnValue(now+600001);await loadIndex();expect(get).toHaveBeenCalledTimes(4);clock.mockRestore()
})
it('a missing index is not cached',async()=>{
 vi.mocked(get).mockResolvedValue(null);await expect(loadIndex()).rejects.toThrow('being built');await expect(loadIndex()).rejects.toThrow('being built');expect(get).toHaveBeenCalledTimes(4)
})
it('writes exactly sixty-four hash shards, then the services and metadata',async()=>{
 const id='a'.repeat(64),c={services:[],endpoints:{[id]:[]},meta:{indexedAt:'now'}} as unknown as Catalogue
 await saveCatalogue(c)
 expect(writeBlob).toHaveBeenCalledTimes(66);expect(vi.mocked(writeBlob).mock.calls.at(-2)?.[0]).toBe('x402/index/services.json');expect(vi.mocked(writeBlob).mock.calls.at(-1)?.[0]).toBe('x402/index/meta.json')
 expect(writeBlob).toHaveBeenCalledWith(`x402/index/${shard(id)}`,{[id]:[]},true)
})
