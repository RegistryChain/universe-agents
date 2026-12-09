import { rowImage } from './rows'

// The default list of the directory: agents with a picture and the most complete profile first.

/** The fields a profile is scored on; the pool query projects these and nothing else. */
export const FEATURE_FIELDS = [
  'name',
  'description',
  'avatar',
  'image',
  'owner',
  'erc8004__agentId',
  'erc8004__agentWallet',
  'erc8004__snapshot.metadata.image',
  'erc8004__snapshot.metadata.description',
  'erc8004__snapshot.metadata.services.endpoint',
  'erc8004__snapshot.metadata.x402Support',
  'erc8004__snapshot.metadata.x402support',
  'erc8004__snapshot.metadata.supportedTrust',
  'erc8004__snapshot.metadata.supportedTrusts',
  'erc8004__snapshot.registrationFile.image',
  'erc8004__reputation.trust.ranked',
]

/** `image` '' = not held to one agent per picture (an agent listed for its checked owner). */
export type Candidate = { id: string; score: number; owner: string; image: string; platform: string }

/** Points for an owner (or agent wallet) that holds a Binance KYC token; such an agent is listed even without a picture of its own. */
export const KYC_POINTS = 4

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const object = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {})

// Names a registry or a test run gave, not a person: "ERC-8004 Agent 422728", "Agent #12", "Test92148".
const PLACEHOLDER = /^(?:erc-?8004\s+)?agent\s*#?\d*$|^test/i

/**
 * Points for what a profile shows. 0 = not featured: the default list needs a picture and a name someone chose.
 * Picture and name 3, description 1 (2 from 40 characters), each service up to 2, a stated payment or trust
 * mechanism 1 each, rated by five or more wallets 5.
 */
export function profileScore(record: Record<string, unknown>): number {
  const file = object(object(record.erc8004__snapshot).metadata)
  const name = text(record.name)
  if (!rowImage(record) || !name || PLACEHOLDER.test(name)) {
    return 0
  }
  const description = text(record.description) || text(file.description)
  const services = Array.isArray(file.services) ? file.services.length : 0
  const trusts = [file.supportedTrust, file.supportedTrusts].some((list) => Array.isArray(list) && list.length > 0)
  return (
    3 +
    (description.length >= 40 ? 2 : description ? 1 : 0) +
    Math.min(services, 2) +
    (file.x402Support === true || file.x402support === true ? 1 : 0) +
    (trusts ? 1 : 0) +
    (object(object(record.erc8004__reputation).trust).ranked === true ? 5 : 0)
  )
}

/** Who made the agent, as far as a record shows: the site of its first service, else its owner. */
export function platformOf(record: Record<string, unknown>): string {
  const services = object(object(record.erc8004__snapshot).metadata).services
  const endpoint = text(object(Array.isArray(services) ? services[0] : null).endpoint)
  try {
    return new URL(endpoint).hostname.split('.').slice(-2).join('.')
  } catch {
    return `owner:${text(record.owner).toLowerCase()}`
  }
}

/** Each further agent of one platform counts this much less, so one platform's agents cannot fill a page. */
const SAME_PLATFORM = 0.5
const PER_OWNER = 2

/**
 * The order of the default list from scored candidates (given newest first): best profile first, one agent per
 * picture, two per owner, platforms mixed. Returns their ids.
 */
export function pickFeatured(candidates: readonly Candidate[], max: number): string[] {
  const owners = new Map<string, number>()
  const platforms = new Map<string, number>()
  const images = new Set<string>()
  return candidates
    .filter((c) => c.score > 0)
    .map((c, newest) => ({ ...c, newest }))
    .sort((a, b) => b.score - a.score || a.newest - b.newest)
    .flatMap((c) => {
      const owned = owners.get(c.owner) ?? 0
      if ((c.image && images.has(c.image)) || owned >= PER_OWNER) {
        return []
      }
      if (c.image) {
        images.add(c.image)
      }
      owners.set(c.owner, owned + 1)
      const earlier = platforms.get(c.platform) ?? 0
      platforms.set(c.platform, earlier + 1)
      return [{ id: c.id, key: c.score - earlier * SAME_PLATFORM, newest: c.newest }]
    })
    .sort((a, b) => b.key - a.key || a.newest - b.newest)
    .slice(0, max)
    .map((c) => c.id)
}
