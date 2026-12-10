import { readBlob } from './store'
import type { FindAnswer, Liveness, Tool } from './types'
export const DAY = 86_400_000
export const SUMMARY_PATH = 'probes/_summary.json'
export type Answered = { id: string; status: Liveness['status']; latencyMs?: number; tools: Tool[]; checkedAt: string }
export type ProbeSummary = NonNullable<FindAnswer['pool']> & { v: 1; at: string; list: Answered[] }
export const recent = (at: string | null | undefined, now = Date.now()) => now - Date.parse(at ?? '') >= 0 && now - Date.parse(at ?? '') < DAY
// Tool schemas stay in individual probes. The summary can hold 2,000 lists of sixty tool names.
export const readSummary = () => readBlob<ProbeSummary>(SUMMARY_PATH, 64 * 1024 * 1024)
export function answeredList(list: Answered[], now = Date.now()) {
  return list.filter(p => p.status === 'live' && recent(p.checkedAt, now)).sort((a, b) => b.checkedAt.localeCompare(a.checkedAt) || a.id.localeCompare(b.id))
}
