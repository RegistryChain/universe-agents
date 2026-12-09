// The agents-on-BNB-Chain slice of entity.id/directory's query: same URL params, match clauses,
// index hints and pipelines as the production directory, without the filters this page does not offer.

export const CHAIN_ID = 56
export const MAX_PAGE_INDEX = 39
export const PER_PAGE_OPTIONS = [25, 40]
export const LIST_MAX_MS = 5000
export const SEARCH_MAX_MS = 8000
/** Best matches of a search that are checked for agents on this chain (under 1 s, measured 2026-12-08). */
export const SEARCH_SCAN = 2000

// No sort by name: walking the name index for one chain's agents took 6 s (measured 2026-12-08), past the list time limit.
/** `best` (the default): the most complete profiles first, see featured.ts. */
export type DirectorySort = 'best' | 'recent' | 'new' | 'old'
const SORTS: DirectorySort[] = ['best', 'recent', 'new', 'old']

export type DirectoryQuery = {
  q: string
  sort: DirectorySort
  /** 0-based, capped at MAX_PAGE_INDEX. */
  page: number
  limit: number
}

type Input = URLSearchParams | Record<string, string | undefined>

const read = (input: Input, key: string) => (input instanceof URLSearchParams ? input.get(key) : input[key]) ?? ''

export function parseDirectoryQuery(input: Input): DirectoryQuery {
  const page = Number.parseInt(read(input, 'page'), 10)
  const limit = Number.parseInt(read(input, 'limit'), 10)
  const sort = read(input, 'sort') as DirectorySort
  return {
    q: read(input, 'q').slice(0, 200),
    sort: SORTS.includes(sort) ? sort : 'best',
    page: Number.isFinite(page) ? Math.min(Math.max(page, 0), MAX_PAGE_INDEX) : 0,
    limit: PER_PAGE_OPTIONS.includes(limit) ? limit : PER_PAGE_OPTIONS[0],
  }
}

export function serializeDirectoryQuery(query: DirectoryQuery): string {
  const sp = new URLSearchParams()
  if (query.q) sp.set('q', query.q)
  if (query.sort !== 'best') sp.set('sort', query.sort)
  if (query.limit !== PER_PAGE_OPTIONS[0]) sp.set('limit', String(query.limit))
  if (query.page) sp.set('page', String(query.page))
  return sp.toString()
}

/** One-letter searches match too much to rank; they list everything instead. */
export const searchTerm = (q: string) => (q.trim().length >= 2 ? q.trim() : '')

/** Recently added is newest record first (`_id`), which is also what follows the best profiles; the others sort by registration date. */
export function sortOf(sort: DirectorySort): { sortField: '_id' | 'birthdate'; sortDir: 1 | -1 } {
  return sort === 'recent' || sort === 'best' ? { sortField: '_id', sortDir: -1 } : { sortField: 'birthdate', sortDir: sort === 'old' ? 1 : -1 }
}

/**
 * Agents on BNB Chain that are not hidden. The importer stores `erc8004__chainId` as a number, records
 * written through Entity.ID as a string, so both spellings are named.
 */
export function buildMatch(sort: DirectorySort): Record<string, unknown> {
  return {
    $and: [
      { registrar: { $in: ['AI', 'ai'] } },
      { erc8004__chainId: { $in: [CHAIN_ID, String(CHAIN_ID)] } },
      // Oldest first skips undated records and placeholder dates.
      ...(sort === 'old' ? [{ $or: [{ birthdate: { $gte: '1600-01-02' } }, { birthdate: { $gte: new Date('1600-01-02') } }] }] : []),
      { v3k__hidden: { $ne: true } },
    ],
  }
}

/** The index each sort walks, so no page sorts 376K agents in memory (8004-sync's partial agent indexes). */
export const HINTS: Record<'_id' | 'birthdate', Record<string, number>> = {
  _id: { erc8004__chainId: 1, _id: -1 },
  birthdate: { erc8004__chainId: 1, birthdate: -1 },
}

const searchCompound = (q: string) => ({
  must: [{ text: { query: q, path: ['name', 'keywords', 'description'] } }],
  should: [{ phrase: { query: q, path: 'name', score: { boost: { value: 5 } } } }],
})

/** The list pipeline for one page; `fields` become the projection. */
export function buildPipeline(query: DirectoryQuery, fields: string[]): Record<string, unknown>[] {
  const q = searchTerm(query.q)
  const { sortField, sortDir } = sortOf(query.sort)
  const match = { $match: buildMatch(query.sort) }
  const page = [
    { $skip: query.page * query.limit },
    { $limit: query.limit },
    { $project: { _id: 0, ...Object.fromEntries(fields.map((f) => [f, 1])) } },
  ]
  if (!q) {
    // No _id tiebreak: {field, _id} cannot use the single-field indexes, and index order keeps ties stable.
    return [match, { $sort: { [sortField]: sortDir } }, ...page]
  }
  // $search already returns best score first; a $sort would read every match before the first page.
  // shortcut: the search index has no chain field, so the search runs over every record (5.7M) and a word common
  // elsewhere ("limited") read hits for 15 s before finding an agent here. Only the best SEARCH_SCAN matches are
  // checked; map erc8004__chainId in the Atlas Search index to search inside the chain instead.
  return [{ $search: { index: 'default', compound: searchCompound(q) } }, { $limit: SEARCH_SCAN }, match, ...page]
}

/** The number of agents to show: a first page that is not full is the whole result, even when the search did not count it. */
export function totalOf(total: null | number, limit: number, page: number, rowsOnPage: number): null | number {
  return total ?? (page === 0 && rowsOnPage < limit ? rowsOnPage : null)
}

/** Pages the pager offers, never past MAX_PAGE_INDEX; an unknown total opens the next page while this one is full. */
export function pageCountOf(total: null | number, limit: number, page: number, rowsOnPage: number): number {
  const known = total === null ? (rowsOnPage === limit ? page + 2 : page + 1) : Math.ceil(total / limit)
  return Math.max(1, Math.min(known, MAX_PAGE_INDEX + 1))
}

/** 1-based page buttons around `current` (1-based): 1 … p-1 p p+1 … last; 0 marks a gap. */
export function pageWindow(current: number, count: number): number[] {
  const pages = [...new Set([1, count, current, current + 1, current - 1])].filter((p) => p >= 1 && p <= count).sort((a, b) => a - b)
  return pages.flatMap((p, i) => (i > 0 && p - pages[i - 1] > 1 ? [0, p] : [p]))
}
