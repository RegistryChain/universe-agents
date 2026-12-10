import { createHash, randomBytes } from 'node:crypto'
import { FindError } from './shared'
import { listDay, readBlob, safeId, writeBlob } from './store'
import type { CallAnswer, Resource, ResourceAnswer } from './types'
export type Receipt = { v: 1; id: string; resourceId: string; tool: string; outcome: CallAnswer['outcome']; ms: number; at: string; argsHash: string; resultHash?: string; via: 'web' | 'mcp' }
export const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
export const dayPrefix = (now: number) => `calls/${new Date(now).toISOString().slice(0, 10).replaceAll('-', '')}/`
// shortcut: Blob quotas are non-atomic across instances; use an atomic store before scaling call traffic.
let pending: Promise<void> = Promise.resolve()
async function serial<T>(run: () => Promise<T>): Promise<T> {
  const before = pending; let release!: () => void
  pending = new Promise<void>((resolve) => { release = resolve }); await before
  try { return await run() } finally { release() }
}
export async function reserveReceipt(resourceId: string, tool: string, args: Record<string, unknown>, via: 'web' | 'mcp') {
  return serial(async () => {
    const now = Date.now(), prefix = dayPrefix(now), folder = `${prefix}${safeId(resourceId)}/`
    const blobs = await listDay(prefix)
    if (blobs.length >= 500 || blobs.filter((b) => b.pathname.startsWith(folder)).length >= 30) throw new FindError('Call limit reached. Try again tomorrow.', 429)
    const path = `${folder}${now}-${randomBytes(4).toString('hex')}.json`
    const receipt: Receipt = { v: 1, id: hash(path).slice(0, 12), resourceId, tool, outcome: 'failed', ms: 0, at: new Date(now).toISOString(), argsHash: hash(args), via }
    // Reserve before contacting a provider: an interrupted call still counts and leaves a receipt.
    await writeBlob(path, receipt)
    return { path, receipt }
  })
}
export async function finishReceipt(reserved: Awaited<ReturnType<typeof reserveReceipt>>, outcome: Receipt['outcome'], ms: number, result?: unknown) {
  const receipt = { ...reserved.receipt, outcome, ms, ...(result === undefined ? {} : { resultHash: hash(result) }) }
  await writeBlob(reserved.path, receipt, true)
  return receipt.id
}
export async function receiptEvidence(resources: Resource[], now = Date.now(), signal?: AbortSignal) {
  if (!resources.length) return []
  const cutoff = now - 30 * 86_400_000, ids = new Set(resources.map((r) => r.id)), safeIds = new Set(resources.map((r) => safeId(r.id)))
  const days = await Promise.all(Array.from({ length: 31 }, (_, i) => listDay(dayPrefix(now - i * 86_400_000))))
  const paths = days.flat().filter((b) => safeIds.has(b.pathname.split('/')[2]))
  const receipts: Receipt[] = []
  // Bound concurrent Blob downloads even when one resource has a full month of calls.
  for (let i = 0; i < paths.length; i += 24) {
    signal?.throwIfAborted()
    const batch = await Promise.all(paths.slice(i, i + 24).map((b) => readBlob<Receipt>(b.pathname)))
    receipts.push(...batch.filter((r): r is Receipt => !!r && r.v === 1 && ids.has(r.resourceId) && Date.parse(r.at) >= cutoff && Date.parse(r.at) <= now))
  }
  return receipts
}
export function summarize(receipts: Receipt[]): ResourceAnswer['receipts'] {
  const byTool: Record<string, number> = Object.create(null)
  for (const r of receipts) if (r.outcome === 'completed') byTool[r.tool] = (byTool[r.tool] ?? 0) + 1
  return { completed: receipts.filter((r) => r.outcome === 'completed').length, failed: receipts.filter((r) => r.outcome !== 'completed').length, last: receipts.map((r) => r.at).sort().at(-1) ?? null, byTool }
}
// shortcut: receipts are not tied to distinct callers, so a provider can make its own; count distinct signed callers once calls need a wallet.
export function applyReceipts(resource: Resource, receipts: Receipt[], now = Date.now()): Resource {
  const completed = receipts.filter((r) => r.resourceId === resource.id && r.outcome === 'completed' && Date.parse(r.at) >= now - 30 * 86_400_000 && Date.parse(r.at) <= now).sort((a, b) => b.at.localeCompare(a.at))
  const newest = new Map<string, Receipt>()
  for (const r of completed) if (!newest.has(r.tool)) newest.set(r.tool, r)
  const skills = resource.skills.map((s) => { const receipt = s.ref?.startsWith('mcp:') ? newest.get(s.ref.slice(4)) : undefined; return receipt ? { ...s, grade: 'proven' as const, ref: receipt.id } : s })
  for (const [tool, receipt] of newest) if (!skills.some((s) => s.ref === receipt.id)) skills.push({ text: `${tool.replace(/[_-]/g, ' ')}: ${resource.tools?.find((t) => t.name === tool)?.description ?? ''}`, grade: 'proven', ref: receipt.id })
  return { ...resource, skills }
}
