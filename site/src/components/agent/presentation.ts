import type { RowNames } from '@/lib/directory/names'

export function httpsUrl(value: string): URL | null {
  if (!URL.canParse(value)) return null
  const url = new URL(value)
  return url.protocol === 'https:' && !url.username && !url.password ? url : null
}

export function agentNumber(value: string): bigint | null {
  if (!/^\d{1,78}$/.test(value)) return null
  const id = BigInt(value)
  return id < 2n ** 256n ? id : null
}

export function preferredHolder(names: RowNames, owner: string, agentWallet: string) {
  const ownerName = names[owner.toLowerCase()]
  const walletName = names[agentWallet.toLowerCase()]
  if (ownerName?.handle) return { holder: ownerName, source: 'owner' }
  if (walletName?.handle) return { holder: walletName, source: 'agent wallet' }
  return ownerName ? { holder: ownerName, source: 'owner' } : { holder: walletName, source: 'agent wallet' }
}
