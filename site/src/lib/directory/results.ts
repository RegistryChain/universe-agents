import { type Db, MongoClient } from 'mongodb'
import { getAddress } from 'viem'

import { recentOwnedOnChain } from './chain'
import { buildPipeline, CHAIN_ID, type DirectoryQuery, HINTS, LIST_MAX_MS, SEARCH_MAX_MS, searchTerm, sortOf } from './query'
import { DIRECTORY_ROW_FIELDS, type DirectoryRow, mapDirectoryRow } from './rows'

// The Entity.ID resolver database: the same records entity.id/directory lists. Read-only here.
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

/** Agents on BNB Chain from the nightly directory counts; null when the count is missing. */
async function chainTotal(db: Db): Promise<null | number> {
  const doc = await db.collection(FACETS_COLLECTION).findOne({ _id: 'v1' } as never, { maxTimeMS: 2000, projection: { chain: 1 } })
  const row = (Array.isArray(doc?.chain) ? doc.chain : []).find((r: { v?: unknown }) => String(r?.v) === String(CHAIN_ID))
  return typeof row?.n === 'number' ? row.n : null
}

export async function getDirectoryResults(query: DirectoryQuery): Promise<DirectoryResults> {
  try {
    const db = await database()
    if (!db) {
      return { status: 'unavailable' }
    }
    const q = searchTerm(query.q)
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
        avatar: 1,
        image: 1,
        birthdate: 1,
        owner: 1,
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
