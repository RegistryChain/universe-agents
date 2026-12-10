import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { boundedText } from '@/lib/inboxStore'
export { boundedText }
export const RESPONSE_LIMIT = 256 * 1024

export function publicAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number)
    return !(a === 0 || a === 10 || a === 127 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a === 100 && b >= 64 && b <= 127 || a >= 224 || a === 198 && (b === 18 || b === 19))
  }
  if (isIP(address) !== 6 || address.includes('%')) return false
  // URL canonicalisation expands dotted IPv4 tails to hex before the range check.
  const canonical = new URL(`https://[${address}]/`).hostname.slice(1, -1)
  const halves = canonical.split('::'), left = halves[0] ? halves[0].split(':') : [], right = halves[1] ? halves[1].split(':') : []
  const words = (halves.length === 2 ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right] : left).map((x) => parseInt(x, 16))
  if (words.slice(0, 5).every((x) => x === 0) && words[5] === 0xffff) return publicAddress(`${words[6] >> 8}.${words[6] & 255}.${words[7] >> 8}.${words[7] & 255}`)
  // Only global unicast; excludes unspecified, loopback, ULA, link-local and multicast, plus transition ranges.
  return words[0] >= 0x2000 && words[0] <= 0x3fff && words[0] !== 0x2002 && !(words[0] === 0x2001 && (words[1] === 0 || words[1] === 0xdb8))
}
export function staticUrl(raw: string): URL {
  const url = new URL(raw), host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (url.protocol !== 'https:' || url.username || url.password || isIP(host.replace(/^\[|\]$/g, '')) || host === 'localhost' || /\.(localhost|local|internal)$/.test(host)) throw new Error('Endpoint must use a public HTTPS host.')
  if (/[{}]/.test(raw)) throw new Error('Endpoint contains an unfilled template.')
  return url
}
export async function checkUrl(raw: string, signal?: AbortSignal): Promise<URL> {
  const url = staticUrl(raw), host = url.hostname.toLowerCase().replace(/\.$/, '')
  const resolution = lookup(host, { all: true })
  const addresses = signal ? await abortable(resolution, signal) : await resolution
  if (!addresses.length || addresses.some(({ address }) => !publicAddress(address))) throw new Error('Endpoint resolves to a non-public address.')
  return url
}
export async function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted()
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new Error('Endpoint timed out.'))
    signal.addEventListener('abort', abort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}
export async function safeFetch(raw: string, options: { body?: string; session?: string; signal?: AbortSignal; timeout?: number } = {}): Promise<Response> {
  const signal = options.signal ?? AbortSignal.timeout(options.timeout ?? 8000)
  let target = raw
  for (let i = 0; i <= 2; i++) {
    const url = await checkUrl(target, signal)
    // shortcut: DNS is checked before fetch but not pinned to the connection; pin DNS in a transport before hostile rebinding becomes a practical risk.
    const headers: Record<string, string> = { 'user-agent': 'OpenAgent/0.1 (+https://openagent.ing)', accept: 'application/json, text/event-stream' }
    if (options.body !== undefined) { headers['content-type'] = 'application/json'; headers['mcp-protocol-version'] = '2025-06-18' }
    if (options.session && new URL(raw).origin === url.origin) headers['mcp-session-id'] = options.session
    const response = await fetch(url, { method: options.body === undefined ? 'GET' : 'POST', body: options.body, headers, redirect: 'manual', credentials: 'omit', cache: 'no-store', signal })
    if (![301, 302, 303, 307, 308].includes(response.status)) return response
    await response.body?.cancel()
    const location = response.headers.get('location')
    if (!location || i === 2) throw new Error('Endpoint redirected too many times.')
    target = new URL(location, url).href
  }
  throw new Error('Endpoint redirect failed.')
}
