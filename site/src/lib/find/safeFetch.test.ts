import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }))
import { lookup } from 'node:dns/promises'
import { checkUrl, publicAddress, safeFetch } from './safeFetch'
beforeEach(() => { vi.restoreAllMocks(); vi.mocked(lookup).mockResolvedValue([{ address: '8.8.8.8', family: 4 }] as never) })
describe('outbound address boundary', () => {
  it.each(['127.0.0.1', '10.5.6.7', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.1.1', '100.64.0.1', '100.127.255.255', '224.0.0.1', '255.255.255.255', '0.0.0.0', '::', '::1', 'fc00::1', 'fd00::1', 'fe80::1', 'febf::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1'])('rejects %s', (ip) => expect(publicAddress(ip)).toBe(false))
  it.each(['8.8.8.8', '100.63.255.255', '172.15.0.1', '172.32.0.1', '2606:4700:4700::1111', '::ffff:808:808'])('allows public DNS answer %s', (ip) => expect(publicAddress(ip)).toBe(true))
  it.each(['http://example.com', 'https://user:pass@example.com', 'https://8.8.8.8', 'https://[2606:4700::1111]', 'https://localhost.', 'https://a.local', 'https://a.internal', 'https://a.localhost'])('rejects URL %s', async (url) => { await expect(checkUrl(url)).rejects.toThrow() })
  it('rejects mixed public and private DNS answers', async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: '8.8.8.8', family: 4 }, { address: '::ffff:c0a8:1', family: 6 }] as never)
    await expect(checkUrl('https://example.com')).rejects.toThrow('non-public')
  })
  it('rechecks redirects and never follows a private redirect', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 302, headers: { location: 'https://internal.example' } }))
    vi.mocked(lookup).mockResolvedValueOnce([{ address: '8.8.8.8', family: 4 }] as never).mockResolvedValueOnce([{ address: '192.168.0.1', family: 4 }] as never)
    await expect(safeFetch('https://example.com')).rejects.toThrow('non-public')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][1]).toMatchObject({ redirect: 'manual', credentials: 'omit', headers: { 'user-agent': 'OpenAgent/0.1 (+https://openagent.ing)' } })
  })
  it('allows only two redirects and strips sessions on cross-origin hops', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 307, headers: { location: 'https://other.example/mcp' } }))
    await expect(safeFetch('https://example.com/mcp', { body: '{}', session: 'secret-session' })).rejects.toThrow('too many')
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(fetcher.mock.calls[1][1]?.headers).not.toHaveProperty('mcp-session-id')
  })
})

it('rejects unfilled templates before DNS', async () => {
  vi.mocked(lookup).mockClear()
  await expect(checkUrl('https://public.example/agents/{agentId}/card')).rejects.toThrow('unfilled template')
  expect(lookup).not.toHaveBeenCalled()
})
