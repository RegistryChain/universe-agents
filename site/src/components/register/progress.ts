import type { Hex } from 'viem'

export type Sent = { hash: Hex; owner: string; name: string; agentId?: string }

export function parseSent(value: string | null): Sent | null {
  if (!value) return null
  try {
    const sent = JSON.parse(value)
    if (
      !sent ||
      typeof sent !== 'object' ||
      typeof sent.hash !== 'string' ||
      !/^0x[0-9a-fA-F]{64}$/.test(sent.hash) ||
      typeof sent.owner !== 'string' ||
      !/^0x[0-9a-fA-F]{40}$/.test(sent.owner) ||
      typeof sent.name !== 'string'
    )
      return null
    if (sent.agentId !== undefined && (typeof sent.agentId !== 'string' || !/^\d{1,78}$/.test(sent.agentId))) return null
    return {
      hash: sent.hash,
      owner: sent.owner,
      name: sent.name.slice(0, 80),
      ...(sent.agentId === undefined ? {} : { agentId: sent.agentId }),
    }
  } catch {
    return null
  }
}
