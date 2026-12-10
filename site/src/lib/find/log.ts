import { randomBytes } from 'node:crypto'
import { del, list } from '@vercel/blob'
import { after } from 'next/server'
import { SCORE_VERSION } from './rank'
import { storageToken, writeBlob } from './store'
import type { FindAnswer, FindRequest } from './types'
const day = (now: number) => new Date(now).toISOString().slice(0, 10).replaceAll('-', '')
let prunedDay = '', lastBrowse = -Infinity
// shortcut: bounded cleanup can leave old logs queued; use scheduled batches when daily expiry exceeds this budget.
export async function pruneFinds(now = Date.now()) {
  const today = day(now)
  if (prunedDay === today) return
  prunedDay = today
  const token = storageToken(), cutoff = day(now - 30 * 86_400_000)
  const page = await list({ prefix: 'finds/', limit: 300, token })
  const expired = page.blobs.filter((b) => /^finds\/\d{8}\//.test(b.pathname) && b.pathname.split('/')[1] < cutoff)
  if (expired.length) await del(expired.map((b) => b.pathname), { token })
}
export function logFind(request: FindRequest, answer: FindAnswer, via: 'web' | 'mcp', automaticBrowse = false, now = Date.now()) {
  if (!request.task && automaticBrowse) {
    if (now - lastBrowse < 60_000) return
    lastBrowse = now
  }
  const { protocol, live, free, kyc, corp, sources, limit } = request
  const record = { v: 1, at: new Date(now).toISOString(), via, scoreVersion: SCORE_VERSION, task: request.task.slice(0, 120).trim(), filters: { protocol, live, free, kyc, corp, sources, limit }, sources: answer.sources.map(({ id, found, error }) => ({ id, found, ...(error ? { error } : {}) })), results: answer.ranked.map((r, i) => ({ id: r.resource.id, rank: i + 1, score: r.score })), rejected: answer.rejected.length }
  after(async () => {
    await writeBlob(`finds/${day(now)}/${now}-${randomBytes(4).toString('hex')}.json`, record).catch(() => {})
    await pruneFinds(now).catch(() => {})
  })
}
