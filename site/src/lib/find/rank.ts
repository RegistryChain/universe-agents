import type { FindRequest, Grade, Liveness, Rejected, Resource, Scored } from './types'
export const SCORE_VERSION = 1
export const SCORE_DATE = '2026-12-10'
export const PART_WEIGHTS = { skill: 0.5, liveness: 0.2, accountability: 0.2, price: 0.1 } as const
export const GRADE_WEIGHTS: Record<Grade, number> = { claimed: 0.4, probed: 0.65, attested: 0.8, proven: 1 }
export const gradeWeight = GRADE_WEIGHTS
const stop = new Set('a an the and or of to for in on at is are be with that this it as by from i me my find agent agents tool tools can please'.split(' '))
export const tokens = (s: string): string[] => (s.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter((w) => !stop.has(w))
// shortcut: word overlap, not meaning ("price" does not match "quote"); use embeddings when a provider we already have offers them.
function similarityFor(task: string, corpus: string[]) {
  const frequencies = new Map<string, number>()
  for (const doc of corpus) for (const word of new Set(tokens(doc))) frequencies.set(word, (frequencies.get(word) ?? 0) + 1)
  const words = [...new Set(tokens(task))].map((word) => [word, 1 + Math.log((1 + corpus.length) / (1 + (frequencies.get(word) ?? 0)))] as const)
  const total = words.reduce((sum, [, weight]) => sum + weight, 0)
  return (text: string) => {
    const present = new Set(tokens(text))
    return total ? words.reduce((sum, [word, weight]) => sum + (present.has(word) ? weight : 0), 0) / total : 0
  }
}
export function similarity(task: string, text: string, corpus: string[] = [text]): number {
  return similarityFor(task, corpus)(text)
}
export function livenessScore(l: Liveness): number {
  const base = l.status === 'down' ? 0 : l.status === 'live' ? ((l.latencyMs ?? Infinity) < 1500 ? 1 : (l.latencyMs ?? Infinity) < 4000 ? 0.85 : 0.7) : l.status === 'needs-key' ? 0.3 : l.status === 'asks-payment' ? 0.6 : 0.4
  return base * ((l.checks ?? 0) >= 5 ? 0.5 + 0.5 * Math.min(l.answered ?? 0, l.checks!) / l.checks! : 1)
}
export function ineligible(r: Resource, q: FindRequest): string | null {
  if (q.protocol && !r.protocols.includes(q.protocol)) return `Does not offer ${q.protocol.toUpperCase()}.`
  if (q.live && r.liveness.status !== 'live') return r.liveness.status === 'unchecked' ? 'Endpoint has not been checked.' : 'Endpoint did not answer a free probe.'
  if (q.free && (r.price.kind === 'x402' || r.liveness.status === 'asks-payment')) return 'Asks for payment.'
  if (q.kyc && !r.accountability.kyc) return 'No Binance KYC token on record.'
  if (q.corp && r.source !== 'bsc') return 'Not an Agent Corporation.'
  if (!q.task.trim() && !['live', 'unchecked'].includes(r.liveness.status)) return 'Last endpoint check did not succeed.'
  return null
}
export function rank(resources: Resource[], q: FindRequest, evidence: Record<string, { distinct?: number; signedCompleted?: number; anonymous?: number }> = {}): { ranked: Scored[]; rejected: Rejected[] } {
  const corpus = resources.flatMap((r) => r.skills.map((s) => s.text)), rejected: Rejected[] = []
  const scoreSkill = similarityFor(q.task, corpus)
  const scored = resources.map((resource): Scored => {
    const matches = resource.skills.map((s) => { const sim = scoreSkill(s.text); return { text: s.text, grade: s.grade, similarity: sim, credit: sim * gradeWeight[s.grade] } }).sort((a, b) => b.credit - a.credit).slice(0, 5)
    const weights = [1, 0.5, 0.25, 0.125, 0.0625]
    const skill = !q.task.trim() ? Math.max(0, ...resource.skills.map((s) => gradeWeight[s.grade])) : matches.reduce((n, s, i) => n + s.credit * weights[i], 0) / weights.slice(0, matches.length).reduce((a, b) => a + b, 0) || 0
    const a = resource.accountability, l = resource.liveness, p = resource.price
    const parts = { skill, liveness: livenessScore(l), accountability: resource.source === 'bsc' ? (a.kyc ? 0.4 : 0) + (a.name ? 0.25 : 0) + (a.charter ? 0.2 : 0) + ((a.ratedBy ?? 0) >= 5 ? 0.15 : 0) : 0, price: p.kind === 'free' ? 1 : p.kind === 'x402' && p.amount ? 0.6 : 0.4 }
    const reasons: string[] = [], caveats: string[] = [...(resource.caveats ?? [])]
    if (q.task.trim() && matches[0]?.credit > 0) reasons.push(`closest skill (${matches[0].grade}): ${matches[0].text}`)
    else if (q.task.trim()) caveats.push('no skill clearly matches the task')
    if (matches.some((m) => m.credit > 0) && matches.filter((m) => m.credit > 0).every((m) => m.grade === 'claimed')) caveats.push('relevant skills are self-declared only')
    if (l.status === 'live') reasons.push(`answered in ${l.latencyMs ?? 0} ms${l.checks ? `, ${l.answered ?? 0} of the last ${l.checks} ${l.checks === 1 ? 'check' : 'checks'}` : ''}`)
    if (l.status === 'down') caveats.push('endpoint did not answer')
    if (l.status === 'unchecked') caveats.push('endpoint has not been checked')
    if (l.status === 'needs-key') caveats.push('endpoint needs a key')
    if (resource.source !== 'bsc') caveats.push('no accountable owner on record')
    if (a.kyc) reasons.push('owner or agent wallet holds a Binance KYC token')
    if (a.name) reasons.push('owner or agent wallet has a claimed Agent ID name')
    if (a.charter) reasons.push('publishes an Agent Corporation charter')
    if ((a.ratedBy ?? 0) >= 5) reasons.push('rated by at least five distinct wallets')
    if (evidence[resource.id]?.distinct) reasons.push(`completed ${evidence[resource.id].signedCompleted === 1 ? 'call' : 'calls'} from ${evidence[resource.id].distinct} distinct ${evidence[resource.id].distinct === 1 ? 'wallet' : 'wallets'} through Open Agent`)
    if (evidence[resource.id]?.anonymous) reasons.push(`${evidence[resource.id].anonymous} completed anonymous ${evidence[resource.id].anonymous === 1 ? 'call' : 'calls'}`)
    if (p.kind === 'x402') caveats.push('asks for payment over x402; nothing is paid through Open Agent yet')
    if (p.kind === 'unknown' || p.kind === 'x402' && !p.amount) caveats.push('price not published')
    return { resource, score: 100 * (PART_WEIGHTS.skill * parts.skill + PART_WEIGHTS.liveness * parts.liveness + PART_WEIGHTS.accountability * parts.accountability + PART_WEIGHTS.price * parts.price), parts, matches, reasons, caveats }
  })
  return { ranked: scored.filter(({ resource }) => { const why = ineligible(resource, q); if (why) { rejected.push({ resource, why }); return false } return true }).sort((a, b) => (!q.task.trim() ? Number(b.resource.liveness.status === 'live') - Number(a.resource.liveness.status === 'live') : 0) || b.score - a.score || a.resource.id.localeCompare(b.resource.id)), rejected }
}
