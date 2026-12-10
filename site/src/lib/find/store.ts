import { createHash } from 'node:crypto'
import { get, list, put } from '@vercel/blob'
import { boundedText } from './safeFetch'
import { FindError } from './shared'
export const safeId = (id: string) => createHash('sha256').update(id).digest('hex')
export function storageToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN
  if (!token) throw new FindError('Find and call storage is not set up here.')
  return token
}
export async function readBlob<T>(path: string, maxBytes = 512 * 1024): Promise<T | null> {
  const result = await get(path, { access: 'private', token: storageToken(), useCache: false })
  if (!result) return null
  if (result.statusCode !== 200) throw new Error('Stored evidence could not be read.')
  const raw = await boundedText(result.stream, maxBytes)
  if (raw === null) throw new Error('Stored evidence is too large.')
  return JSON.parse(raw) as T
}
export async function writeBlob(path: string, value: unknown, overwrite = false) {
  await put(path, JSON.stringify(value), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: overwrite, token: storageToken() })
}
export async function listDay(prefix: string) {
  const blobs = []
  let cursor: string | undefined
  do {
    const result = await list({ prefix, limit: 1000, cursor, token: storageToken() })
    blobs.push(...result.blobs)
    if (!result.hasMore) return blobs
    if (!result.cursor || result.cursor === cursor) throw new FindError('Call storage could not be counted. Try again later.')
    cursor = result.cursor
  } while (cursor)
  return blobs
}
