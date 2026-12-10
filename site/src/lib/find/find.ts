import { applyProbe, fresh, probe, storedProbe, type Probe } from './probe'
import { listDay, safeId } from './store'
import { answeredList, DAY, readSummary, recent } from './summary'
import { applyReceipts, receiptEvidence, summarize } from './receipts'
import { abortable } from './safeFetch'
import { rank } from './rank'
import { accountability, bscCandidates, type Candidate, registryCandidates, resolveResource } from './sources'
import type { FindAnswer, FindRequest, ResourceAnswer } from './types'
export function deduplicate(candidates: Candidate[]) {
  const seen = new Set<string>()
  return [...candidates].sort((a, b) => Number(b.resource.source === 'bsc') - Number(a.resource.source === 'bsc')).filter((c) => {
    let key = c.resource.endpoints.mcp ?? c.resource.id
    try { key = new URL(key).href.replace(/\/$/, '') } catch { /* An id without an endpoint stays distinct. */ }
    if (seen.has(key)) return false
    seen.add(key); return true
  })
}
export async function find(request: FindRequest): Promise<FindAnswer> {
  const sources: FindAnswer['sources'] = []
  const browse = !request.task.trim() && (!request.sources || request.sources.includes('bsc'))
  const summary = browse ? await abortable(readSummary(), AbortSignal.timeout(3000)).catch(() => null) : null
  const current = summary?.v === 1 && recent(summary.at) ? summary : null
  const answered = new Map(answeredList(current?.list ?? []).map(p => [p.id, p]))
  let pool: FindAnswer['pool']
  const groups = await Promise.all((request.sources ?? (current ? ['bsc'] : ['bsc', 'mcp-registry'])).map(async (id) => {
    const start = Date.now(), label = id === 'bsc' ? 'Agent Corporations on BNB Chain' : 'Official MCP Registry'
    try {
      let { candidates, found } = await abortable(id === 'bsc' ? bscCandidates(request.task) : registryCandidates(request.task), AbortSignal.timeout(10_000))
      if (browse && id === 'bsc') {
        const valid = candidates.filter(c => c.resource.protocols.length)
        pool = current ? { declared: current.declared, valid: current.valid, checked: current.checked, answered: current.answered, at: current.at } : { declared: found, valid: valid.length, checked: 0, answered: 0, at: null }
        if (current) {
          const blobs = await abortable(listDay('probes/'), AbortSignal.timeout(3000)).catch(() => null)
          const checked = new Set(blobs?.filter(b => recent(b.uploadedAt.toISOString())).map(b => b.pathname))
          const unchecked = blobs ? valid.filter(c => !answered.has(c.resource.id) && !checked.has(`probes/${safeId(c.resource.id)}.json`)).slice(0, 60) : []
          candidates = [...valid.filter(c => answered.has(c.resource.id)), ...unchecked]
        } else candidates = valid.slice(0, 60)
      }
      sources.push({ id, label, found, ms: Date.now() - start }); return candidates
    } catch { sources.push({ id, label, found: 0, ms: Date.now() - start, error: `${label} could not be reached.` }); return [] }
  }))
  const candidates = deduplicate(groups.flat()), resources = candidates.map((c) => c.resource)
  const evidenceSignal = AbortSignal.timeout(3000)
  let evidenceUnavailable = false
  const stored: (Probe | null)[] = Array(resources.length).fill(null)
  let next = 0
  const [, receipts] = await Promise.all([Promise.all(Array.from({ length: Math.min(16, resources.length) }, async () => {
    while (next < resources.length && !evidenceSignal.aborted) {
      const i = next++
      stored[i] = await abortable(storedProbe(resources[i]), evidenceSignal).catch(() => null)
    }
  })), abortable(receiptEvidence(resources, Date.now(), evidenceSignal), evidenceSignal).catch(() => { evidenceUnavailable = true; return [] })])
  for (const [i, c] of candidates.entries()) {
    const entry = answered.get(c.resource.id)
    if (fresh(stored[i], c.resource, Date.now(), DAY)) c.resource = applyProbe(c.resource, stored[i]!)
    else if (entry && !stored[i]) c.resource = { ...c.resource, liveness: { status: entry.status, latencyMs: entry.latencyMs, checkedAt: entry.checkedAt }, tools: entry.tools, skills: [...c.resource.skills, ...entry.tools.map(t => ({ text: t.name.replace(/[_-]/g, ' '), grade: 'probed' as const, ref: `mcp:${t.name}` }))], ...(c.resource.endpoints.mcp ? { price: { kind: 'free' } as const } : {}), caveats: [...(c.resource.caveats ?? []), 'stored probe details could not be read'] }
  }
  const completed = Object.fromEntries(resources.map((r) => [r.id, summarize(receipts.filter((x) => x.resourceId === r.id))]))
  for (const c of candidates) c.resource = applyReceipts(c.resource, receipts)
  // Probe before eligibility filtering: unchecked candidates must be able to pass a live-only search.
  const leading = current ? [] : rank(candidates.map((c) => c.resource), { task: request.task }).ranked.filter(({ resource }) => {
    const i = candidates.findIndex((c) => c.resource.id === resource.id)
    return (resource.endpoints.mcp || resource.endpoints.a2a) && !fresh(stored[i], resource)
  }).slice(0, 8)
  let probed = 0
  await Promise.all(leading.map(async ({ resource }) => {
    const i = candidates.findIndex((c) => c.resource.id === resource.id)
    try { candidates[i].resource = applyReceipts(applyProbe(resources[i], await probe(resources[i], stored[i])), receipts); probed++ } catch { /* Missing storage must not become invented probe evidence. */ }
  }))
  await abortable(accountability(candidates), AbortSignal.timeout(3000)).catch(() => {})
  const result = rank(candidates.map((c) => c.resource), request, completed)
  if (evidenceUnavailable) for (const scored of result.ranked) scored.caveats.push('stored call evidence could not be read')
  for (const r of [...result.ranked.map((s) => s.resource), ...result.rejected.map((s) => s.resource)]) if (r.tools) r.tools = r.tools.map(({ name, description }) => ({ name, description }))
  return { ...(browse ? { pool: pool ?? { declared: 0, valid: 0, checked: 0, answered: 0, at: null } } : {}), sponsored: [], task: request.task, sources, probed, ranked: result.ranked.slice(0, request.limit ?? 10), rejected: result.rejected }
}
export async function inspect(rawId: unknown): Promise<ResourceAnswer> {
  const candidate = await resolveResource(rawId)
  const [p, receipts] = await Promise.all([probe(candidate.resource), receiptEvidence([candidate.resource])])
  candidate.resource = applyReceipts(applyProbe(candidate.resource, p), receipts)
  await accountability([candidate])
  return { resource: candidate.resource, receipts: summarize(receipts), history: p.history }
}
