import { lookup as dnsLookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'

import { zeroAddress } from 'viem'

import { identityAbi, universeNamesAbi } from './abi'
import { IDENTITY, type Deps } from './config'
import { NAME_SUFFIX, parseLabel, Refusal } from './input'
import { receipts, scanLogs } from './logs'

/**
 * Exports profile (GET /api/names/profile/<label> logic), fetchRegistration, safeUrl, PROFILE_KEYS. Server only.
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

export async function profile(rawLabel: string, deps: Deps, fetchJson: (uri: string) => Promise<unknown> = fetchRegistration) {
  const label = parseLabel(rawLabel)
  const [holder, verified] = await deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'resolve', args: [label] })
  if (holder === zeroAddress) throw new Refusal(`${label}${NAME_SUFFIX} is not claimed on BNB Chain`, 404)
  const [onChain, values, logs] = await Promise.all([
    deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'check', args: [holder] }),
    Promise.all(PROFILE_KEYS.map((key) => deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName: 'text', args: [holder, key] }))),
    scanLogs(deps),
  ])
  const [, , agentLinked, agentId, agentStillControlled, checkedIn] = onChain
  let agent = null
  if (agentLinked) {
    const tokenURI = await deps.client.readContract({ address: IDENTITY, abi: identityAbi, functionName: 'tokenURI', args: [agentId] }).catch(() => '')
    agent = { id: agentId.toString(), stillControlled: agentStillControlled, tokenURI, registration: tokenURI ? await fetchJson(tokenURI) : null, untrusted: true }
  }
  return {
    label,
    name: label + NAME_SUFFIX,
    holder,
    verified,
    checkedIn,
    agent,
    text: Object.fromEntries(PROFILE_KEYS.map((key, i) => [key, values[i]])) as Record<(typeof PROFILE_KEYS)[number], string>,
    receipts: receipts(logs, holder),
  }
}
