import { type Db, MongoClient, ObjectId } from 'mongodb'
import { unstable_cache } from 'next/cache'
import { getAddress } from 'viem'

import { kycHolders } from '@/lib/bsc/kyc'

import { recentOwnedOnChain } from './chain'
import { type Candidate, FEATURE_FIELDS, KYC_POINTS, pickFeatured, platformOf, profileScore } from './featured'
import { buildMatch, buildPipeline, CHAIN_ID, type DirectoryQuery, HINTS, LIST_MAX_MS, MAX_PAGE_INDEX, PER_PAGE_OPTIONS, SEARCH_MAX_MS, searchTerm, sortOf } from './query'
import { DIRECTORY_ROW_FIELDS, type DirectoryRow, mapDirectoryRow } from './rows'

// Our index of the ERC-8004 registry. Read-only here.
const COLLECTION = 'entityresolverrecords'
const FACETS_COLLECTION = 'directoryfacets'

export type DirectoryResults =
  | {
      status: 'ok'
      rows: DirectoryRow[]
      /** Null: not counted (a search, or oldest first). */
      totalCount: null | number
    }
  | { status: 'unavailable' }

let client: Promise<MongoClient> | undefined

/** Null when no database is configured; one shared connection per server instance. */
function database(): Promise<Db> | null {
  const uri = process.env.RESOLVER_MONGODB_URI?.trim()
  if (!uri) {
    return null
  }
  if (!client) {
    client = new MongoClient(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 5000 }).connect()
    // A failed connect is not kept, so the next request tries again.
    client.catch(() => (client = undefined))
  }
  return client.then((c) => c.db())
}

/** The nightly directory count for this chain; null when it is missing. */
async function facetTotal(db: Db): Promise<null | number> {
  const doc = await db.collection(FACETS_COLLECTION).findOne({ _id: 'v1' } as never, { maxTimeMS: 2000, projection: { chain: 1 } })
  const row = (Array.isArray(doc?.chain) ? doc.chain : []).find((r: { v?: unknown }) => String(r?.v) === String(CHAIN_ID))
  return typeof row?.n === 'number' ? row.n : null
}

/**
 * How many agents the list holds, counted for real and kept for ten minutes: the nightly count ran behind the
 * live one by 44 agents on 2026-12-09, and the number is on the page beside the rows. The count takes about
 * 1.5 s, so it is never in the path of a page that does not already have it.
 */
const liveTotal = unstable_cache(
  async (): Promise<null | number> => {
    const db = await database()
    if (!db) {
      return null
    }
    return db.collection(COLLECTION).countDocuments(buildMatch('best'), { maxTimeMS: 10_000 })
  },
  ['directory-total-v1'],
  { revalidate: 600 },
)

/** Agents on BNB Chain: the live count, falling back to the nightly one. */
async function chainTotal(db: Db): Promise<null | number> {
  return (await liveTotal().catch(() => null)) ?? (await facetTotal(db).catch(() => null))
}

// Most agents carry their platform's stock picture: of the newest 20,000, about 580 have a picture of their own
// (measured 2026-12-09), so the pool is that large. It is read once in ten minutes.
const POOL = 20_000
const POOL_MAX_MS = 20_000
const RANKED_INDEX = { 'erc8004__reputation.ratings.walletAvg': -1 }

/**
 * Record ids of the default list, best profile first (see featured.ts), kept for ten minutes.
 * shortcut: profiles are scored at read time over the newest POOL agents plus the rated ones, so an older agent
 * with a full profile is not in the list; store the score in the index (8004-sync) to rank all of them.
 */
export type MarketSample = {
  /** Agents read for these counts: the newest ones plus the rated ones. */
  sample: number
  /** Distinct owner or agent wallets among them that hold a Binance KYC token. */
  checkedOwners: number
  /** Agents among them with a chosen name and a picture no other agent uses. */
  fullProfiles: number
  /** Agents among them that publish at least one service endpoint. */
  withServices: number
}

const FIND_FIELDS = [...DIRECTORY_ROW_FIELDS, 'description', 'keywords', 'erc8004__reputation.ratings', 'openagent', 'x402Support', 'x402support',
  'erc8004__snapshot.metadata.description', 'erc8004__snapshot.metadata.services', 'erc8004__snapshot.metadata.openagent',
  'erc8004__snapshot.metadata.x402Support', 'erc8004__snapshot.metadata.x402support',
  'erc8004__snapshot.registrationFile.description', 'erc8004__snapshot.registrationFile.openagent',
  'erc8004__snapshot.registrationFile.x402Support', 'erc8004__snapshot.registrationFile.x402support']
const hasCallableService = (record: Record<string, unknown>) => {
  const services = (record.erc8004__snapshot as { metadata?: { services?: unknown } } | undefined)?.metadata?.services
  return Array.isArray(services) && services.some((s) => s && typeof s.name === 'string' && /^(mcp|a2a)$/i.test(s.name) && typeof s.endpoint === 'string' && s.endpoint.trim())
}

const POOL_PROJECTION = Object.fromEntries([...new Set([...FEATURE_FIELDS.filter((f) => !FIND_FIELDS.some((parent) => f.startsWith(`${parent}.`))), ...FIND_FIELDS])].map((f) => [f, 1]))
// shortcut: the full browse pool is cached per instance to stay below Next's 2 MB entry limit; use a shared paged cache when cold-instance reads become costly.
let newestPool: { at: number; records: Promise<Record<string, unknown>[]> } | undefined
async function readNewestPool(db: Db) {
  if (!newestPool || Date.now() - newestPool.at >= 600_000) {
    const records = db.collection(COLLECTION).find(buildMatch('best'), { hint: HINTS._id, maxTimeMS: POOL_MAX_MS, projection: POOL_PROJECTION }).sort({ _id: -1 }).limit(POOL).toArray()
    newestPool = { at: Date.now(), records }
    records.catch(() => { if (newestPool?.records === records) newestPool = undefined })
  }
  return newestPool.records
}

const featured = unstable_cache(
  async (): Promise<{ ids: string[]; stats: MarketSample | null; callable: Record<string, unknown>[]; callableCount: number }> => {
    const db = await database()
    if (!db) {
      return { ids: [], stats: null, callable: [], callableCount: 0 }
    }
    const col = db.collection(COLLECTION)
    const projection = POOL_PROJECTION
    const [rated, newest] = await Promise.all([
      // Agents rated by five or more wallets are few; 8004-sync's partial index holds just them.
      col
        .find({ 'erc8004__reputation.trust.ranked': true, ...buildMatch('best') }, { hint: RANKED_INDEX, maxTimeMS: LIST_MAX_MS, projection })
        .toArray()
        .catch(() => []),
      readNewestPool(db),
    ])
    const pool = [...rated, ...newest]
    // Owners and agent wallets that hold a Binance KYC token; a failed read only leaves that part of the score out.
    const kyc = await kycHolders(pool.flatMap((record) => [String(record.owner ?? ''), String(record.erc8004__agentWallet ?? '')])).catch(() => new Set<string>())
    const seen = new Set<string>()
    const ownPictures = new Set<string>()
    let withServices = 0
    const candidates = pool.flatMap((record): Candidate[] => {
      const id = String(record._id)
      if (seen.has(id)) {
        return []
      }
      seen.add(id)
      const row = mapDirectoryRow(record)
      const checked = kyc.has(row.owner.toLowerCase()) || kyc.has(row.agentWallet.toLowerCase())
      if (profileScore(record) > 0) {
        ownPictures.add(row.image)
      }
      const services: unknown = (record.erc8004__snapshot as { metadata?: { services?: unknown } } | undefined)?.metadata?.services
      if (Array.isArray(services) && services.some((s) => typeof (s as { endpoint?: unknown })?.endpoint === 'string' && (s as { endpoint: string }).endpoint.trim())) {
        withServices++
      }
      return [
        {
          id,
          image: checked ? '' : row.image,
          owner: row.owner.toLowerCase(),
          platform: platformOf(record),
          score: profileScore(record) + (checked ? KYC_POINTS : 0),
        },
      ]
    })
    return {
      callable: newest.filter(hasCallableService).slice(0, 60).map(({ _id, ...record }) => record),
      callableCount: newest.filter(hasCallableService).length,
      ids: pickFeatured(candidates, (MAX_PAGE_INDEX + 1) * Math.max(...PER_PAGE_OPTIONS)),
      stats: { checkedOwners: kyc.size, fullProfiles: ownPictures.size, sample: seen.size, withServices },
    }
  },
  ['directory-featured-v6'],
  { revalidate: 600 },
)

/** Counts over the sample the default list is built from; null when it could not be read. */
export async function getMarketSample(): Promise<MarketSample | null> {
  return featured().then(
    (f) => f.stats,
    () => null,
  )
}

/** One page of the default list, in its order; [] past its end or when it could not be built (the newest agents follow). */
async function featuredPage(db: Db, query: DirectoryQuery): Promise<Record<string, unknown>[]> {
  const ids = (await featured().then((f) => f.ids, () => [] as string[])).slice(query.page * query.limit, (query.page + 1) * query.limit)
  if (!ids.length) {
    return []
  }
  const records = await db
    .collection(COLLECTION)
    .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }, { maxTimeMS: LIST_MAX_MS, projection: Object.fromEntries(DIRECTORY_ROW_FIELDS.map((f) => [f, 1])) })
    .toArray()
  return records.sort((a, b) => ids.indexOf(String(a._id)) - ids.indexOf(String(b._id)))
}

export async function getDirectoryResults(query: DirectoryQuery): Promise<DirectoryResults> {
  try {
    const db = await database()
    if (!db) {
      return { status: 'unavailable' }
    }
    const q = searchTerm(query.q)
    if (!q && query.sort === 'best') {
      const [records, total] = await Promise.all([featuredPage(db, query), chainTotal(db).catch(() => null)])
      if (records.length) {
        return { status: 'ok', rows: records.map(mapDirectoryRow), totalCount: total }
      }
    }
    const [records, total] = await Promise.all([
      db
        .collection(COLLECTION)
        .aggregate(
          buildPipeline(query, DIRECTORY_ROW_FIELDS),
          // A $search stage picks its own plan; a hint there fails the query.
          q ? { maxTimeMS: SEARCH_MAX_MS } : { hint: HINTS[sortOf(query.sort).sortField], maxTimeMS: LIST_MAX_MS },
        )
        .toArray(),
      // The nightly count answers only for the whole list.
      q || query.sort === 'old' ? null : chainTotal(db).catch(() => null),
    ])
    return { status: 'ok', rows: records.map(mapDirectoryRow), totalCount: total }
  } catch (err) {
    console.error('[directory] list failed:', err instanceof Error ? err.name : 'unknown')
    return { status: 'unavailable' }
  }
}

/** One agent's record by its ERC-8004 id on BNB Chain; null when unknown or the database is not configured. */
export async function getAgentRecord(agentId: string): Promise<null | Record<string, unknown>> {
  if (!/^\d{1,15}$/.test(agentId)) {
    return null
  }
  const db = await database()
  if (!db) {
    return null
  }
  return db.collection(COLLECTION).findOne(
    // The importer writes the id as a string, older records as a number.
    { erc8004__chainId: { $in: [CHAIN_ID, String(CHAIN_ID)] }, erc8004__agentId: { $in: [agentId, Number(agentId)] }, v3k__hidden: { $ne: true } },
    {
      maxTimeMS: LIST_MAX_MS,
      projection: {
        _id: 0,
        name: 1,
        description: 1,
        keywords: 1,
        openagent: 1,
        x402Support: 1,
        x402support: 1,
        avatar: 1,
        image: 1,
        birthdate: 1,
        owner: 1,
        entityid: 1,
        erc8004__agentId: 1,
        erc8004__agentWallet: 1,
        erc8004__tokenURI: 1,
        erc8004__snapshot: 1,
        erc8004__reputation: 1,
      },
    },
  )
}

/** Up to 100 agents on BNB Chain owned by `owner`, newest first; unavailable without a database. */
export async function getOwnedAgents(owner: string): Promise<DirectoryResults> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(owner)) {
    return { status: 'ok', rows: [], totalCount: 0 }
  }
  try {
    const db = await database()
    if (!db) {
      return { status: 'unavailable' }
    }
    const records = await db
      .collection(COLLECTION)
      .find(
        // Records store the owner checksummed (importer) or lower-case (older ones).
        { owner: { $in: [getAddress(owner), owner.toLowerCase()] }, erc8004__chainId: { $in: [CHAIN_ID, String(CHAIN_ID)] }, v3k__hidden: { $ne: true } },
        { hint: { owner: 1 }, maxTimeMS: LIST_MAX_MS, projection: Object.fromEntries(DIRECTORY_ROW_FIELDS.map((f) => [f, 1])) },
      )
      .sort({ _id: -1 })
      .limit(100)
      .toArray()
    const indexed = records.map(mapDirectoryRow)
    // An agent registered in the last hours may not be in the index yet: it comes from the registry itself.
    const fresh = await recentOwnedOnChain(getAddress(owner), new Set(indexed.map((r) => r.agentId))).catch(() => [])
    const rows = [...fresh.map(mapDirectoryRow), ...indexed]
    return { status: 'ok', rows, totalCount: rows.length }
  } catch (err) {
    console.error('[directory] owned list failed:', err instanceof Error ? err.name : 'unknown')
    return { status: 'unavailable' }
  }
}

/** Find candidates share the directory's single cached newest-20,000 read; the index remains read-only. */
export async function getFindCandidates(task: string): Promise<{ records: Record<string, unknown>[]; found: number }> {
  if (!task.trim()) {
    const db = await database()
    if (!db) throw new Error('Agent Corporation index is unavailable.')
    const records = (await readNewestPool(db)).filter(hasCallableService).map(({ _id, ...record }) => record)
    return { records, found: records.length }
  }
  const db = await database()
  if (!db) throw new Error('Agent Corporation index is unavailable.')
  const records = await db.collection(COLLECTION).aggregate(buildPipeline({ q: task, sort: 'best', page: 0, limit: 40 }, FIND_FIELDS), { maxTimeMS: SEARCH_MAX_MS }).toArray()
  return { records, found: records.length }
}
