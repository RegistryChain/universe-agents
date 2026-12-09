import { lookup as dnsLookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'

import { getAddress, isAddress, zeroAddress, type Address } from 'viem'

import { agentIdAbi, identityAbi, universeNamesAbi } from './abi'
import { AGENT_ID, IDENTITY, type Deps } from './config'
import { nameOf, parseHandle, Refusal } from './input'
import { receipts, scanLogs } from './logs'

/**
 * Exports profile (GET /api/names/profile/<name or wallet> logic), the Profile type, fetchRegistration, safeUrl, PROFILE_KEYS. Server only.
 * `agent.registration` (JSON from the agent's own tokenURI) and every `text` value are untrusted: render them as text.
 */
export const PROFILE_KEYS = ['description', 'url', 'avatar', 'agent-card', 'x402'] as const

const MAX_BYTES = 100_000
type Lookup = (host: string, opts: { all: true }) => Promise<{ address: string; family: number }[]>

const blocked = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  blocked.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [
  ['::', 127],
  ['64:ff9b::', 96],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const)
  blocked.addSubnet(net, bits, 'ipv6')

/**
 * Node's BlockList also matches IPv4-mapped IPv6 (::ffff:10.0.0.1) against the IPv4 rules.
 * https on port 443 only, and every address the host resolves to is public (no localhost, private, link-local).
 * shortcut: DNS is checked, not pinned, so a rebinding host can race it; pin the IP with an undici dispatcher if this
 * ever fetches with credentials.
 */
export async function safeUrl(raw: string, lookup: Lookup = dnsLookup): Promise<boolean> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return false
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (/(^|\.)(localhost|local|internal)$/i.test(host)) return false
  try {
    const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true })
    return addresses.length > 0 && addresses.every((a) => !blocked.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4'))
  } catch {
    return false
  }
}

async function readCapped(body: ReadableStream<Uint8Array>): Promise<string | null> {
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return Buffer.concat(chunks).toString('utf8')
    size += value.byteLength
    if (size > MAX_BYTES) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
}

/** The agent's registration JSON from an https:, ipfs: (via ipfs.io) or data: URI; null for anything else, too big, slow or not JSON. */
export async function fetchRegistration(uri: string, fetchFn: typeof fetch = fetch, lookup: Lookup = dnsLookup): Promise<unknown> {
  try {
    const data = /^data:application\/json((?:;[^;,]*)*),(.*)$/is.exec(uri)
    if (data) {
      const text = /;base64/i.test(data[1]!) ? Buffer.from(data[2]!, 'base64').toString('utf8') : decodeURIComponent(data[2]!)
      return Buffer.byteLength(text) > MAX_BYTES ? null : JSON.parse(text)
    }
    let url = uri.startsWith('ipfs://') ? `https://ipfs.io/ipfs/${uri.slice(7).replace(/^ipfs\//, '')}` : uri
    for (let hop = 0; hop < 3; hop++) {
      if (!(await safeUrl(url, lookup))) return null
      const res = await fetchFn(url, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(5_000) })
      const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
      if (location) {
        url = new URL(location, url).toString()
        continue
      }
      if (!res.ok || !res.body) return null
      const text = await readCapped(res.body)
      return text === null ? null : JSON.parse(text)
    }
    return null
  } catch {
    return null
  }
}

type Text = Record<(typeof PROFILE_KEYS)[number], string>
type Agent = {
  id: string
  /** The agent's own wallet in the ERC-8004 registry (zero address when it has none): what `<handle>.ai` resolves to. */
  wallet: Address
  /** The agent's owner in the ERC-8004 registry. */
  owner: Address
  stillControlled: boolean
  tokenURI: string
  registration: unknown
  untrusted: true
}

/** A claimed page: the wallet and everything on it. An unclaimed one: its name only, never its wallet. */
export type Profile =
  | { handle: string; registered: true; claimed: false }
  | {
      handle: string
      registered: true
      claimed: true
      wallet: Address
      verified: boolean
      checkedIn: boolean
      agent: Agent | null
      text: Text
      receipts: ReturnType<typeof receipts>
    }

/** By Agent ID name (`alice` / `alice.ai`) or by 0x wallet. 404 for a name the Agent ID registry does not know. */
export async function profile(input: string, deps: Deps, fetchJson: (uri: string) => Promise<unknown> = fetchRegistration): Promise<Profile> {
  const raw = String(input ?? '').trim()
  let handle: string
  if (isAddress(raw)) {
    // The contract names a wallet only after it claimed its page, so an unclaimed wallet is not tied to its name here.
    const [, claimedHandle] = await deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'check', args: [getAddress(raw)] })
    if (!claimedHandle) throw new Refusal(`${raw} has no claimed page here`, 404)
    handle = claimedHandle
  } else {
    handle = parseHandle(raw)
  }
  const [wallet, verified] = await deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'resolve', args: [handle] })
  if (wallet === zeroAddress) {
    const owner = await deps.client.readContract({ address: AGENT_ID, abi: agentIdAbi, functionName: 'ownerOfHandle', args: [handle] })
    if (owner === zeroAddress) throw new Refusal(`${nameOf(handle)} is not an Agent ID name`, 404)
    // The hackathon forbids a name-to-wallet lookup, so a page its holder has not claimed shows the name and nothing else.
    return { handle, registered: true, claimed: false }
  }
  const [onChain, values, logs] = await Promise.all([
    deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'check', args: [wallet] }),
    Promise.all(PROFILE_KEYS.map((key) => deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'text', args: [wallet, key] }))),
    scanLogs(deps),
  ])
  const [, , , agentLinked, agentId, agentStillControlled, checkedIn] = onChain
  let agent: Agent | null = null
  if (agentLinked) {
    const read = <T,>(functionName: 'tokenURI' | 'getAgentWallet' | 'ownerOf', fallback: T) =>
      deps.client.readContract({ address: IDENTITY, abi: identityAbi, functionName, args: [agentId] }).catch(() => fallback) as Promise<T>
    const [tokenURI, agentWallet, agentOwner] = await Promise.all([
      read<string>('tokenURI', ''),
      read<Address>('getAgentWallet', zeroAddress),
      read<Address>('ownerOf', zeroAddress),
    ])
    agent = {
      id: agentId.toString(),
      // A name resolves to the agent's own wallet when it has one, else to the wallet that owns it.
      wallet: agentWallet !== zeroAddress ? agentWallet : agentOwner,
      owner: agentOwner,
      stillControlled: agentStillControlled,
      tokenURI,
      registration: tokenURI ? await fetchJson(tokenURI) : null,
      untrusted: true,
    }
  }
  return {
    handle,
    registered: true,
    claimed: true,
    wallet,
    verified,
    checkedIn,
    agent,
    text: Object.fromEntries(PROFILE_KEYS.map((key, i) => [key, values[i]])) as Text,
    receipts: receipts(logs, wallet),
  }
}
