/** One table row: public on-chain fields of an ERC-8004 agent on BNB Chain. */
export type DirectoryRow = {
  /** ERC-8004 agent id on BNB Chain (decimal string). */
  agentId: string
  name: string
  formed: string
  /** Avatar image (https, IPFS via gateway, or a small data: image), or '' for initials. */
  image: string
  owner: string
  /** The agent's wallet when it differs from the owner, else ''. */
  agentWallet: string
  /** The agent's own name under entity.id (resolves on ENS), or '' when the index has none. */
  entityId: string
}

/** The fields the list pipeline projects; `mapDirectoryRow` reads nothing else. */
export const DIRECTORY_ROW_FIELDS = [
  'entityid',
  'name',
  'birthdate',
  'avatar',
  'image',
  'erc8004__snapshot.metadata.image',
  'erc8004__snapshot.registrationFile.image',
  'erc8004__agentId',
  'owner',
  'erc8004__agentWallet',
]

const text = (value: unknown) => (typeof value === 'string' && value.trim().toUpperCase() !== 'NULL' ? value.trim() : '')
const address = (value: unknown) => (/^0x[0-9a-fA-F]{40}$/.test(text(value)) ? text(value) : '')

/** `birthdate` as YYYY-MM-DD, from an ISO string or a Date. */
export function formedDay(value: unknown): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10)
  }
  const day = text(value).slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : ''
}

const IPFS_GATEWAY = 'https://ipfs.filebase.io/ipfs/'
// Public gateways that rate-limit or are gone; their links go through Filebase instead.
const PUBLIC_GATEWAY = /^https:\/\/(?:ipfs\.io|dweb\.link|cloudflare-ipfs\.com|gateway\.pinata\.cloud)\/ipfs\//

export function ipfsGatewayUrl(uri: string): string {
  if (uri.startsWith('ipfs://')) {
    return `${IPFS_GATEWAY}${uri.slice('ipfs://'.length).replace(/^ipfs\//, '')}`
  }
  return uri.replace(PUBLIC_GATEWAY, IPFS_GATEWAY)
}

// Inline data: images bloat every page of rows; larger ones fall back to initials.
const MAX_DATA_IMAGE = 20_000

/** The first usable image among `avatar`, `image` (string or list) and the agent card's image. */
export function rowImage(record: Record<string, unknown>): string {
  const snapshot = (record.erc8004__snapshot ?? {}) as Record<string, Record<string, unknown> | undefined>
  const candidates = [record.avatar, record.image, snapshot.metadata?.image, snapshot.registrationFile?.image].flat()
  for (const candidate of candidates) {
    const url = ipfsGatewayUrl(text(candidate))
    if (url.startsWith('https://') || (url.startsWith('data:image/') && url.length <= MAX_DATA_IMAGE)) {
      return url
    }
  }
  return ''
}

export function mapDirectoryRow(record: Record<string, unknown>): DirectoryRow {
  const agentId = text(String(record.erc8004__agentId ?? ''))
  const owner = address(record.owner)
  const agentWallet = address(record.erc8004__agentWallet)
  return {
    agentId,
    name: text(record.name) || `Agent ${agentId}`,
    formed: formedDay(record.birthdate),
    image: rowImage(record),
    owner,
    agentWallet: agentWallet.toLowerCase() === owner.toLowerCase() ? '' : agentWallet,
    // Database text shown as a name: only a plain lowercase host name passes.
    entityId: /^[a-z0-9-]{1,80}(\.[a-z0-9-]{1,40}){1,4}$/.test(String(record.entityid ?? '')) ? String(record.entityid) : '',
  }
}

/** "Minara AI" → "MA", "Agent #1120" → "AG": words that start with a letter or digit only. */
export function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter((word) => /^[\p{L}\d]/u.test(word))
  const letters = words.length === 1 ? words[0].slice(0, 2) : words.slice(0, 2).map((word) => word[0]).join('')
  return letters.toUpperCase() || '?'
}
