import { createHash, randomBytes } from 'node:crypto'
import { entitlement } from './pricing'
import { FindError } from './shared'
import { listDay, readBlob, safeId, writeBlob } from './store'
import type { CallAnswer, Resource, ResourceAnswer, Price, Usage } from './types'
export type Receipt = { v: 1; id: string; resourceId: string; tool: string; outcome: CallAnswer['outcome']; ms: number; at: string; argsHash: string; resultHash?: string; via: 'web' | 'mcp'; caller: string | null; self: boolean; providerPrice: Price | null; paid: false }
export const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
export function dayPrefix(now: number) {
  const prefix = process.env.FIND_RECEIPT_PREFIX || 'calls'
  // A separate deployment with its own caller-hashing key needs its own receipt ledger.
  // Keep one path segment so resource IDs remain in the same position when reading evidence.
  if (!/^calls(?:-[a-z0-9]{1,32})?$/.test(prefix)) throw new FindError('Call receipt storage is not configured.', 503)
  return `${prefix}/${new Date(now).toISOString().slice(0, 10).replaceAll('-', '')}/`
}
// shortcut: Blob quotas are non-atomic across instances; use an atomic store before scaling call traffic.
let pending: Promise<void> = Promise.resolve()
async function serial<T>(run: () => Promise<T>): Promise<T> {
  const before = pending; let release!: () => void
  pending = new Promise<void>((resolve) => { release = resolve }); await before
  try { return await run() } finally { release() }
}
export async function reserveReceipt(resourceId: string, tool: string, args: Record<string, unknown>, via: 'web' | 'mcp', identity: { caller: string | null; quotaHash: string | null; self: boolean } = { caller: null, quotaHash: null, self: false }) {
  return serial(async () => {
    const now = Date.now(), prefix = dayPrefix(now), folder = `${prefix}${safeId(resourceId)}/`
    const blobs = await listDay(prefix)
    const plan = entitlement(identity.quotaHash), walletTag = identity.quotaHash?.slice(0, 12)
    const count = walletTag ? blobs.filter((b) => b.pathname.endsWith(`-${walletTag}.json`)).length : blobs.filter((b) => !/-[a-f0-9]{12}\.json$/.test(b.pathname)).length
    const limit = 'callsPerDay' in plan ? plan.callsPerDay : plan.sitePoolPerDay
    const reset = Math.ceil((Date.parse(new Date(now + 86_400_000).toISOString().slice(0, 10)) - now) / 1000)
    const personal: Usage = { limit, remaining: Math.max(0, limit - count), reset }
    const resource: Usage = { limit: plan.perResourcePerDay, remaining: Math.max(0, plan.perResourcePerDay - blobs.filter((b) => b.pathname.startsWith(folder)).length), reset }
    const usage = personal.remaining <= resource.remaining ? personal : resource
    if (!usage.remaining) throw new FindError('Call limit reached. Try again tomorrow.', 429, usage)
    const path = `${folder}${now}-${randomBytes(4).toString('hex')}${walletTag ? `-${walletTag}` : ''}.json`
    const receipt: Receipt = { v: 1, id: hash(path).slice(0, 12), resourceId, tool, outcome: 'failed', ms: 0, at: new Date(now).toISOString(), argsHash: hash(args), via, caller: identity.caller, self: identity.self, providerPrice: null, paid: false }
    // Reserve before contacting a provider: an interrupted call still counts and leaves a receipt.
    await writeBlob(path, receipt)
    return { path, receipt, usage: { ...usage, remaining: usage.remaining - 1 } }
  })
}
export async function finishReceipt(reserved: Awaited<ReturnType<typeof reserveReceipt>>, outcome: Receipt['outcome'], ms: number, result?: unknown, providerPrice: Price | null = null) {
  const receipt = { ...reserved.receipt, outcome, ms, providerPrice, ...(result === undefined ? {} : { resultHash: hash(result) }) }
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
export function summarize(receipts: Receipt[], now = Date.now()): ResourceAnswer['receipts'] {
  receipts = receipts.filter(r => Date.parse(r.at) >= now - 30 * 86_400_000 && Date.parse(r.at) <= now)
  const byTool: Record<string, number> = Object.create(null)
  for (const r of receipts) if (r.outcome === 'completed') byTool[r.tool] = (byTool[r.tool] ?? 0) + 1
  const proven = receipts.filter((r) => r.outcome === 'completed' && r.caller && r.self === false)
  const provenByTool = Object.fromEntries([...new Set(proven.map((r) => r.tool))].map((tool) => [tool, new Set(proven.filter((r) => r.tool === tool).map((r) => r.caller)).size]))
  return { completed: receipts.filter((r) => r.outcome === 'completed').length, failed: receipts.filter((r) => r.outcome !== 'completed').length, last: receipts.map((r) => r.at).sort().at(-1) ?? null, byTool, provenByTool, signedCompleted: proven.length, distinct: new Set(proven.map((r) => r.caller)).size, anonymous: receipts.filter((r) => r.outcome === 'completed' && !r.caller).length }
}

export function applyReceipts(resource: Resource, receipts: Receipt[], now = Date.now()): Resource {
  const recent = receipts.filter(r => r.resourceId === resource.id && Date.parse(r.at) >= now - 30 * 86_400_000 && Date.parse(r.at) <= now).sort((a, b) => b.at.localeCompare(a.at))
  const payment = recent.filter(r => r.outcome === 'asked-payment')
  const price: Price = payment.find(r => r.providerPrice?.kind === 'x402' && r.providerPrice.amount)?.providerPrice
    ?? (resource.price.kind === 'x402' ? resource.price : payment.length || resource.liveness.status === 'asks-payment' ? { kind: 'x402' } : recent.some(r => r.outcome === 'completed' && r.paid === false && !r.providerPrice) ? { kind: 'free' } : { kind: 'unknown' })
  const completed = recent.filter(r => r.outcome === 'completed' && r.caller && r.self === false)
  const newest = new Map<string, Receipt>()
  for (const r of completed) if (!newest.has(r.tool)) newest.set(r.tool, r)
  const skills = resource.skills.map((s) => { const receipt = s.ref?.startsWith('mcp:') ? newest.get(s.ref.slice(4)) : undefined; return receipt ? { ...s, grade: 'proven' as const, ref: receipt.id } : s })
  for (const [tool, receipt] of newest) if (!skills.some((s) => s.ref === receipt.id)) skills.push({ text: `${tool.replace(/[_-]/g, ' ')}: ${resource.tools?.find((t) => t.name === tool)?.description ?? ''}`, grade: 'proven', ref: receipt.id })
  return { ...resource, skills, price }
}
