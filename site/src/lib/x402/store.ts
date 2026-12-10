import { get } from '@vercel/blob'
import { boundedText } from '@/lib/find/safeFetch'
import { storageToken, writeBlob } from '@/lib/find/store'
import type { PaidEndpoint } from './types'
import type { Catalogue, IndexedService } from './catalogue'
import { CatalogueError, chunks } from './shared'
export const indexPath = 'x402/index/'
export const shard = (id: string) => `e-${(parseInt(id.slice(0, 8), 16) % 64).toString(16).padStart(2, '0')}.json`
export async function readLarge<T>(path: string): Promise<T | null> {
  const result = await get(path, { access: 'private', token: storageToken(), useCache: false })
  if (!result) return null
  if (result.statusCode !== 200) throw new Error('Stored catalogue could not be read.')
  const raw = await boundedText(result.stream, 32 * 1024 * 1024)
  if (raw === null) throw new Error('Stored catalogue is too large.')
  return JSON.parse(raw) as T
}
let cached: { until: number; value: Promise<{ services: IndexedService[]; meta: Catalogue['meta'] }> } | undefined
export function clearIndexCache() { cached = undefined }
export function loadIndex() {
  if (cached && cached.until > Date.now()) return cached.value
  const value = Promise.all([readLarge<IndexedService[]>(`${indexPath}services.json`), readLarge<Catalogue['meta']>(`${indexPath}meta.json`)]).then(([services, meta]) => {
    if (!services || !meta) throw new CatalogueError('The catalogue is being built. Try again in a few minutes.')
    return { services, meta }
  }).catch(e => { cached = undefined; throw e })
  cached = { until: Date.now() + 600_000, value }; return value
}
export async function loadEndpoints(id: string): Promise<PaidEndpoint[]> {
  const rows = await readLarge<Record<string, PaidEndpoint[]>>(`${indexPath}${shard(id)}`)
  if (!rows || !rows[id]) throw new CatalogueError('This service is being refreshed. Try again shortly.')
  return rows[id]
}
export async function saveCatalogue(c: Catalogue) {
  const shards = Array.from({ length: 64 }, () => ({} as Record<string, PaidEndpoint[]>))
  for (const [id, endpoints] of Object.entries(c.endpoints)) shards[parseInt(id.slice(0, 8), 16) % 64][id] = endpoints
  // shortcut: fixed Blob paths are not transactional; use versioned snapshots if overlapping reindex runs become necessary.
  await chunks(shards.map((value, i) => ({ value, i })), 4, async ({ value, i }) => { await writeBlob(`${indexPath}e-${i.toString(16).padStart(2, '0')}.json`, value, true) })
  await writeBlob(`${indexPath}services.json`, c.services, true)
  await writeBlob(`${indexPath}meta.json`, c.meta, true)
  clearIndexCache()
}
