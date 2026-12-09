import { mapDirectoryRow } from '@/lib/directory/rows'

export type KycWallAgent = { id: string; name: string; image: string }

/** Pure selection over real indexed records and lowercase BAB-holding wallets. */
export function pickKycWall(records: readonly Record<string, unknown>[], holders: ReadonlySet<string>, max = 400): KycWallAgent[] {
  const agents: KycWallAgent[] = []
  const images = new Set<string>()
  const ids = new Set<string>()
  const owners = new Map<string, number>()
  const cap = Math.max(0, Math.min(400, Math.floor(max)))
  for (const record of records) {
    if (agents.length >= cap) break
    // mapDirectoryRow supplies a fallback name; the wall requires a real supplied name.
    if (typeof record.name !== 'string' || !record.name.trim() || record.name.trim().toUpperCase() === 'NULL') continue
    const row = mapDirectoryRow(record)
    const owner = row.owner.toLowerCase()
    const wallet = row.agentWallet.toLowerCase()
    if (!holders.has(owner) && !holders.has(wallet)) continue
    if (!/^\d{1,15}$/.test(row.agentId) || ids.has(row.agentId)) continue
    let image: URL
    try { image = new URL(row.image) } catch { continue }
    if (image.protocol !== 'https:' || !image.hostname || image.username || image.password) continue
    // Fragments do not change the fetched image. Normalize before deduplicating.
    image.hash = ''
    const picture = image.href
    const ownerKey = owner || wallet
    if (images.has(picture) || (owners.get(ownerKey) ?? 0) >= 2) continue
    images.add(picture); ids.add(row.agentId)
    owners.set(ownerKey, (owners.get(ownerKey) ?? 0) + 1)
    agents.push({ id: row.agentId, name: row.name, image: picture })
  }
  return agents
}
