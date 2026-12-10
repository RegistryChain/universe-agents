import { MongoClient } from 'mongodb'
import { unstable_cache } from 'next/cache'
import { buildMatch, HINTS } from '@/lib/directory/query'
import { mapDirectoryRow } from '@/lib/directory/rows'
import { safeId } from '@/lib/find/store'
import { httpsUrl, object, text } from './shared'
import type { Declaration, Resource } from './catalogue'
let connection: Promise<MongoClient> | undefined
export const agentResources = unstable_cache(async (): Promise<(Resource | Declaration)[]> => {
  const uri = process.env.RESOLVER_MONGODB_URI?.trim()
  if (!uri) return []
  if (!connection) { connection = new MongoClient(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 5000 }).connect(); connection.catch(() => { connection = undefined }) }
  const db = (await connection).db()
  const records = await db.collection('entityresolverrecords').find(buildMatch('best'), { hint: HINTS._id, maxTimeMS: 20_000, projection: { name: 1, image: 1, avatar: 1, erc8004__agentId: 1, 'erc8004__snapshot.metadata': 1, 'erc8004__snapshot.registrationFile': 1 } }).sort({ _id: -1 }).limit(20_000).toArray()
  return records.flatMap(parseAgent)
}, ['x402-agents-v2'], { revalidate: 600 })
export function parseAgent(record: Record<string, unknown>): (Resource | Declaration)[] {
  const snapshot = object(record.erc8004__snapshot), metadata = { ...object(snapshot.registrationFile), ...object(snapshot.metadata) }, services = Array.isArray(metadata.services) ? metadata.services.map(object) : []
  if (metadata.x402Support !== true && metadata.x402support !== true && !services.some(s => text(s.name).toLowerCase() === 'x402')) return []
  const row = mapDirectoryRow(record)
  if (!/^\d{1,78}$/.test(row.agentId)) return []
  const endpoints: Resource[] = services.flatMap(s => {
    if (!/^(x402|mcp|a2a|api|web)$/i.test(text(s.name).trim())) return []
    const url = httpsUrl(s.endpoint); if (!url) return []
    const host = new URL(url).hostname.toLowerCase().replace(/\.$/, '')
    if (['t.me', 'telegram.org', 'discord.com', 'discord.gg', 'x.com', 'twitter.com', 'github.com', 'linkedin.com', 'youtube.com', 'medium.com', 'facebook.com', 'instagram.com', 'reddit.com'].some(blocked => host === blocked || host.endsWith(`.${blocked}`))) return []
    const method = 'GET'
    return [{ source: 'bsc' as const, agentId: row.agentId, host: new URL(url).host, name: row.name, image: httpsUrl(row.image) ?? '', tags: ['Agent Corporation'], endpoint: { id: safeId(`${method} ${url}`), url, method, description: text(metadata.description), options: [], price: null, params: [], lastUpdated: null, usage: { calls30d: null, payers30d: null }, verification: { status: 'unchecked' as const, note: 'Declared, not checked.' } } }]
  })
  return endpoints.length ? endpoints : [{ source: 'bsc', agentId: row.agentId, host: '', name: row.name, image: httpsUrl(row.image) ?? '', tags: ['Agent Corporation'], endpoint: null }]
}
