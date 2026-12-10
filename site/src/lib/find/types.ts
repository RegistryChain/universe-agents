export type Grade = 'claimed' | 'probed' | 'attested' | 'proven'
export type Skill = { text: string; grade: Grade; ref?: string }
export type Protocol = 'mcp' | 'a2a'
export type Tool = { name: string; description?: string; inputSchema?: unknown }
export type Liveness = { status: 'live' | 'down' | 'needs-key' | 'asks-payment' | 'unchecked'; latencyMs?: number; checkedAt?: string; error?: string; checks?: number; answered?: number }
export type Price = { kind: 'free' | 'x402' | 'unknown'; amount?: string; asset?: string; network?: string }
export type Resource = {
  id: string
  source: 'bsc' | 'mcp-registry'
  agentId?: string
  owner?: string
  name: string; description: string; image: string
  url: string
  protocols: Protocol[]
  endpoints: Partial<Record<Protocol, string>>
  skills: Skill[]
  caveats?: string[]
  tools?: Tool[]
  liveness: Liveness
  price: Price
  accountability: { kyc: boolean; name: string | null; charter: boolean; ratedBy: number | null }
}
export type Scored = { resource: Resource; score: number; parts: { skill: number; liveness: number; accountability: number; price: number }; matches: { text: string; grade: Grade; similarity: number; credit: number }[]; reasons: string[]; caveats: string[] }
export type Rejected = { resource: Resource; why: string }
export type FindRequest = { task: string; protocol?: Protocol; live?: boolean; free?: boolean; kyc?: boolean; corp?: boolean; sources?: ('bsc' | 'mcp-registry')[]; limit?: number }
export type FindAnswer = { pool?: { declared: number; valid: number; checked: number; answered: number; at: string | null }; sponsored: Scored[]; task: string; sources: { id: string; label: string; found: number; ms: number; error?: string }[]; probed: number; ranked: Scored[]; rejected: Rejected[] }
export type ResourceAnswer = { resource: Resource; receipts: { completed: number; failed: number; last: string | null; byTool: Record<string, number>; distinct?: number; signedCompleted?: number; anonymous?: number; provenByTool?: Record<string, number> }; history: { at: string; ok: boolean; ms: number }[] }
export type Usage = { limit: number; remaining: number; reset: number }
export type CallAnswer = { charge: { provider: Price | null; fee: null; paid: false }; signed: boolean; usage?: Usage; outcome: 'completed' | 'failed' | 'asked-payment'; ms: number; receipt: string; price?: Price; truncated: boolean; untrusted_result?: { content?: { type: string; text?: string }[]; isError?: boolean; structuredContent?: unknown }; error?: string }
