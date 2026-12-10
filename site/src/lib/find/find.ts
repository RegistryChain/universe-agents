import { applyProbe, fresh, probe, storedProbe } from './probe'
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
  const groups = await Promise.all((request.sources ?? ['bsc', 'mcp-registry']).map(async (id) => {
    const start = Date.now(), label = id === 'bsc' ? 'Agent Corporations on BNB Chain' : 'Official MCP Registry'
    try {
      const { candidates, found } = await abortable(id === 'bsc' ? bscCandidates(request.task) : registryCandidates(request.task), AbortSignal.timeout(10_000))
      sources.push({ id, label, found, ms: Date.now() - start }); return candidates
    } catch { sources.push({ id, label, found: 0, ms: Date.now() - start, error: `${label} could not be reached.` }); return [] }
  }))
  const candidates = deduplicate(groups.flat()), resources = candidates.map((c) => c.resource)
  const evidenceSignal = AbortSignal.timeout(3000)
  let evidenceUnavailable = false
  const [stored, receipts] = await Promise.all([Promise.all(resources.map((r) => abortable(storedProbe(r), evidenceSignal).catch(() => null))), abortable(receiptEvidence(resources, Date.now(), evidenceSignal), evidenceSignal).catch(() => { evidenceUnavailable = true; return [] })])
  for (const [i, c] of candidates.entries()) if (fresh(stored[i], c.resource, Date.now(), 86_400_000)) c.resource = applyProbe(c.resource, stored[i]!)
  const completed = Object.fromEntries(resources.map((r) => [r.id, summarize(receipts.filter((x) => x.resourceId === r.id))]))
  for (const c of candidates) c.resource = applyReceipts(c.resource, receipts)
  // Probe before eligibility filtering: unchecked candidates must be able to pass a live-only search.
  const leading = rank(candidates.map((c) => c.resource), { task: request.task }).ranked.filter(({ resource }) => {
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
  return { sponsored: [], task: request.task, sources, probed, ranked: result.ranked.slice(0, request.limit ?? 10), rejected: result.rejected }
}
export async function inspect(rawId: unknown): Promise<ResourceAnswer> {
  const candidate = await resolveResource(rawId)
  const [p, receipts] = await Promise.all([probe(candidate.resource), receiptEvidence([candidate.resource])])
  candidate.resource = applyReceipts(applyProbe(candidate.resource, p), receipts)
  await accountability([candidate])
  return { resource: candidate.resource, receipts: summarize(receipts), history: p.history }
}
