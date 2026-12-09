import 'server-only'

import { MongoClient, type Db } from 'mongodb'
import { unstable_cache } from 'next/cache'
import { kycHolders } from '@/lib/bsc/kyc'
import { pickKycWall, type KycWallAgent } from '@/components/wow/kycWall.pick'
import { FEATURE_FIELDS } from './featured'
import { buildMatch, HINTS, LIST_MAX_MS } from './query'

export { pickKycWall } from '@/components/wow/kycWall.pick'
export type KycWallData = { wallets: number; agents: KycWallAgent[] }

let client: Promise<MongoClient> | undefined

// results.ts keeps its connection and featured pool private. Match its limits here.
function database(): Promise<Db> | null {
  const uri = process.env.RESOLVER_MONGODB_URI?.trim()
  if (!uri) return null
  if (!client) {
    client = new MongoClient(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 5000, socketTimeoutMS: 25_000 }).connect()
    client.catch(() => { client = undefined })
  }
  return client.then((connection) => connection.db())
}

const cachedKycWall = unstable_cache(async (): Promise<KycWallData> => {
  try {
    const db = await database()
    if (!db) return { wallets: 0, agents: [] }
    const collection = db.collection('entityresolverrecords')
    const projection = Object.fromEntries(FEATURE_FIELDS.map((field) => [field, 1]))
    const [rated, newest] = await Promise.all([
      collection.find({ 'erc8004__reputation.trust.ranked': true, ...buildMatch('best') }, {
        hint: { 'erc8004__reputation.ratings.walletAvg': -1 }, maxTimeMS: LIST_MAX_MS, projection,
      }).limit(20_000).toArray(),
      collection.find(buildMatch('best'), { hint: HINTS._id, maxTimeMS: 20_000, projection }).sort({ _id: -1 }).limit(20_000).toArray(),
    ])
    const pool = [...rated, ...newest]
    // kycHolders deduplicates addresses and uses balanceOf multicalls with batchSize: 20_000.
    const holders = await kycHolders(pool.flatMap((record) => [String(record.owner ?? ''), String(record.erc8004__agentWallet ?? '')]))
    return { wallets: holders.size, agents: pickKycWall(pool, holders) }
  } catch {
    return { wallets: 0, agents: [] }
  }
}, ['directory-kyc-wall-v1'], { revalidate: 600 })

/** Distinct holding wallets in the same sample as the homepage; never a fabricated chain-wide count. */
export async function getKycWall(): Promise<KycWallData> {
  try { return await cachedKycWall() } catch { return { wallets: 0, agents: [] } }
}
