import { fresh, probe, storedProbe, type Probe } from './probe'
import { abortable } from './safeFetch'
import { bscCandidates } from './sources'
import { listDay, safeId, writeBlob } from './store'
import { answeredList, DAY, recent, SUMMARY_PATH, type Answered, type ProbeSummary } from './summary'
import type { Resource } from './types'

type Listing = { pathname: string; uploadedAt: Date }
export const probePath = (r: Resource) => `probes/${safeId(r.id)}.json`
export function oldestFirst(resources: Resource[], blobs: Listing[]) {
  const dates = new Map(blobs.map(b => [b.pathname, b.uploadedAt.getTime()]))
  return [...resources].sort((a, b) => (dates.get(probePath(a)) ?? 0) - (dates.get(probePath(b)) ?? 0) || a.id.localeCompare(b.id))
}
export async function probeBatch(resources: Resource[], deadline: number, stored = new Map<string, Probe>()) {
  const hosts = new Map<string, { active: number; failures: number }>(), pending = [...resources], results = new Map<string, Probe>()
  const active = new Set<Promise<void>>()
  let started = 0
  while (pending.length || active.size) {
    let next = -1
    if (started < 1500 && Date.now() < deadline) next = pending.findIndex(r => {
      const h = hosts.get(new URL(r.endpoints.mcp ?? r.endpoints.a2a!).hostname)
      // Reserve the remaining failure slots so concurrent failures cannot launch a sixth request.
      return !h || h.active < 2 && h.failures + h.active < 5
    })
    if (active.size < 16 && next >= 0) {
      const r = pending.splice(next, 1)[0], host = new URL(r.endpoints.mcp ?? r.endpoints.a2a!).hostname
      const h = hosts.get(host) ?? { active: 0, failures: 0 }; hosts.set(host, h)
      h.active++; started++
      const work = probe(r, stored.get(r.id)).then(p => {
        results.set(r.id, p)
        h.failures = p.last.status === 'down' ? h.failures + 1 : 0
      }).finally(() => { h.active--; active.delete(work) })
      active.add(work)
    } else if (active.size) await Promise.race(active)
    else break
  }
  return results
}
export async function recheck() {
  const start = Date.now(), signal = AbortSignal.timeout(285_000)
  const [{ candidates, found }, blobs] = await abortable(Promise.all([bscCandidates(''), listDay('probes/')]), signal)
  const resources = candidates.map(c => c.resource).filter(r => r.endpoints.mcp || r.endpoints.a2a)
  const listed = new Map(blobs.map(b => [b.pathname, b.uploadedAt])), checks = new Map<string, Probe>()
  // Listing metadata selects the work. Only recent checks need their contents for the answer summary.
  const recentResources = resources.filter(r => recent(listed.get(probePath(r))?.toISOString(), start))
  let index = 0
  await Promise.all(Array.from({ length: 16 }, async () => {
    while (index < recentResources.length) {
      signal.throwIfAborted()
      const r = recentResources[index++], p = await abortable(storedProbe(r), signal)
      if (p) checks.set(r.id, p)
    }
  }))
  const results = await abortable(probeBatch(oldestFirst(resources, blobs), start + 265_000, checks), signal)
  for (const [id, p] of results) checks.set(id, p)
  const now = Date.now(), entries: Answered[] = []
  for (const r of resources) {
    const p = checks.get(r.id)
    if (p && fresh(p, r, now, DAY) && p.last.status === 'live') entries.push({ id: r.id, status: p.last.status, latencyMs: p.last.latencyMs, tools: (p.last.tools ?? []).map(({ name }) => ({ name })), checkedAt: p.last.checkedAt! })
  }
  const list = answeredList(entries, now), checked = resources.filter(r => listed.has(probePath(r)) || results.has(r.id)).length
  const summary: ProbeSummary = { v: 1, at: new Date(now).toISOString(), declared: found, valid: resources.length, checked, answered: list.length, list: list.slice(0, 2000) }
  await abortable(writeBlob(SUMMARY_PATH, summary, true), signal)
  const { list: _, v: __, ...counts } = summary
  return { ...counts, probed: results.size }
}
