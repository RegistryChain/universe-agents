import { readCharter } from '@/components/agent/charter'
import { kycHolders } from '@/lib/bsc/kyc'
import { namesOf } from '@/lib/directory/names'
import { readReputation } from '@/lib/directory/reputation'
import { getAgentRecord, getFindCandidates } from '@/lib/directory/results'
import { mapDirectoryRow } from '@/lib/directory/rows'
import { tokens } from './rank'
import { abortable, boundedText, RESPONSE_LIMIT, safeFetch, staticUrl } from './safeFetch'
import { FindError, object, resourceId, text } from './shared'
import type { Resource, Skill } from './types'
export type Candidate = { resource: Resource; wallets: string[] }
export function fromRecord(record: Record<string, unknown>): Candidate {
  const row = mapDirectoryRow(record), snapshot = object(record.erc8004__snapshot), meta = object(snapshot.metadata), file = object(snapshot.registrationFile)
  const services = Array.isArray(meta.services) ? meta.services.slice(0, 60) : []
  const endpoints: Resource['endpoints'] = {}, skills: Skill[] = [], caveats: string[] = []
  const description = text(record.description || meta.description || file.description)
  if (description) skills.push({ text: description, grade: (readReputation(record.erc8004__reputation).wallets ?? 0) >= 5 ? 'attested' : 'claimed' })
  const keywords = Array.isArray(record.keywords) ? record.keywords : typeof record.keywords === 'string' ? record.keywords.split(',') : []
  for (const keyword of keywords.slice(0, 40)) if (text(keyword, 200)) skills.push({ text: text(keyword, 200), grade: 'claimed' })
  for (const entry of services) {
    const service = object(entry), name = text(service.name, 30).toLowerCase(), endpoint = text(service.endpoint, 2048)
    if ((name === 'mcp' || name === 'a2a') && endpoint) {
      try { staticUrl(endpoint); endpoints[name] ??= endpoint }
      catch { caveats.push(/[{}]/.test(endpoint) ? 'declared address is an unfilled template' : 'declared address is not a public https address') }
    }
    for (const tool of [...(Array.isArray(service.mcpTools) ? service.mcpTools : []), ...(Array.isArray(service.a2aSkills) ? service.a2aSkills : [])].slice(0, 60)) {
      const label = typeof tool === 'string' ? text(tool, 400) : `${text(object(tool).name ?? object(tool).id, 128)}: ${text(object(tool).description, 400)}`
      if (label.replace(/[:\s]/g, '')) skills.push({ text: label.replace(/[_-]/g, ' '), grade: 'claimed' })
    }
  }
  return { wallets: [row.owner, row.agentWallet].filter(Boolean), resource: {
    id: `bsc:${row.agentId}`, source: 'bsc', agentId: row.agentId, owner: row.owner, name: row.name.slice(0, 200), description, image: row.image,
    url: `/agent/${row.agentId}`, ...(caveats.length ? { caveats: [...new Set(caveats)] } : {}), protocols: Object.keys(endpoints) as Resource['protocols'], endpoints, skills: skills.slice(0, 120), liveness: { status: 'unchecked' },
    price: { kind: [meta.x402Support, meta.x402support, file.x402Support, file.x402support, record.x402Support, record.x402support].some((v) => v === true) ? 'x402' : 'unknown' },
    accountability: { kyc: false, name: null, charter: !!readCharter(meta.openagent ?? file.openagent ?? record.openagent), ratedBy: readReputation(record.erc8004__reputation).wallets },
  } }
}
const REGISTRY = 'https://registry.modelcontextprotocol.io/v0'
export function fromRegistry(entry: unknown): Candidate | null {
  const raw = object(entry), server = object(raw.server), official = object(object(raw._meta)['io.modelcontextprotocol.registry/official'])
  if (official.status === 'deprecated' || official.status === 'deleted' || official.isLatest === false) return null
  const remote = (Array.isArray(server.remotes) ? server.remotes : []).map(object).find((r) => r.type === 'streamable-http' && typeof r.url === 'string' && r.url.startsWith('https://') && !/[{}]/.test(r.url) && !(Array.isArray(r.headers) && r.headers.some((h) => object(h).isRequired === true)))
  const name = text(server.name, 246)
  if (!name || !remote) return null
  try { resourceId(`mcp:${name}`); const url = new URL(remote.url as string); if (url.username || url.password) return null } catch { return null }
  const title = text(server.title, 200) || name, description = text(server.description)
  const link = text(server.websiteUrl || object(server.repository).url, 2048)
  return { wallets: [], resource: { id: `mcp:${name}`, source: 'mcp-registry', name: title, description, image: '', url: link.startsWith('https://') ? link : '', protocols: ['mcp'], endpoints: { mcp: remote.url as string }, skills: [{ text: `${title}: ${description}`, grade: 'claimed' }], liveness: { status: 'unchecked' }, price: { kind: 'unknown' }, accountability: { kyc: false, name: null, charter: false, ratedBy: null } } }
}
async function registryGet(path: string, signal: AbortSignal) {
  const response = await safeFetch(`${REGISTRY}${path}`, { signal })
  if (!response.ok) { await response.body?.cancel(); throw new Error('Official MCP Registry could not be reached.') }
  const raw = await abortable(boundedText(response.body, RESPONSE_LIMIT), signal)
  if (raw === null) throw new Error('Official MCP Registry response was too large.')
  return object(JSON.parse(raw))
}
export async function registryCandidates(task: string) {
  const words = [...new Set(tokens(task))].sort((a, b) => b.length - a.length).slice(0, 4)
  const signal = AbortSignal.timeout(8000)
  const responses = await Promise.all((words.length ? words : ['']).map((word) => registryGet(`/servers?search=${encodeURIComponent(word)}&version=latest&limit=20`, signal)))
  const all = responses.flatMap((r) => Array.isArray(r.servers) ? r.servers : []).map(fromRegistry).filter((r): r is Candidate => !!r)
  const candidates = [...new Map(all.map((c) => [c.resource.id, c])).values()]
  return { candidates, found: candidates.length }
}
export async function bscCandidates(task: string) {
  const result = await getFindCandidates(task)
  return { candidates: result.records.map(fromRecord), found: result.found }
}
export async function resolveResource(rawId: unknown): Promise<Candidate> {
  const id = resourceId(rawId)
  if (id.startsWith('bsc:')) {
    const record = await getAgentRecord(id.slice(4))
    if (!record) throw new FindError('That Agent Corporation was not found.', 404)
    return fromRecord(record)
  }
  const name = id.slice(4), signal = AbortSignal.timeout(8000)
  const entry = await registryGet(`/servers/${encodeURIComponent(name)}/versions/latest`, signal).catch(() => null)
  let candidate = entry ? fromRegistry(entry) : null
  if (!candidate) {
    const result = await registryGet(`/servers?search=${encodeURIComponent(name)}&version=latest&limit=20`, signal)
    candidate = (Array.isArray(result.servers) ? result.servers : []).map(fromRegistry).find((r) => r?.resource.id === id) ?? null
  }
  if (!candidate || candidate.resource.id !== id) throw new FindError('That public MCP resource was not found.', 404)
  return candidate
}
export async function accountability(candidates: Candidate[]): Promise<void> {
  const wallets = [...new Set(candidates.flatMap((c) => c.wallets).filter((w) => /^0x[0-9a-fA-F]{40}$/.test(w)))]
  if (!wallets.length) return
  const [kyc, names] = await Promise.all([kycHolders(wallets).catch(() => new Set<string>()), namesOf(wallets)])
  for (const candidate of candidates) {
    candidate.resource.accountability.kyc = candidate.wallets.some((w) => kyc.has(w.toLowerCase()))
    candidate.resource.accountability.name = candidate.wallets.map((w) => names[w.toLowerCase()]?.handle).find(Boolean) ?? null
  }
}
