import { zeroAddress } from 'viem'
import { describe, expect, it } from 'vitest'

import { fakeDeps, log } from './fake'
import { AI_REFUSAL } from './input'
import { fetchRegistration, profile, safeUrl } from './profile'

const publicDns = async () => [{ address: '93.184.215.14', family: 4 }]
const W = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'

describe('safeUrl', () => {
  it.each([
    'https://localhost/agent.json',
    'https://api.localhost/agent.json',
    'https://10.0.0.5/agent.json',
    'https://127.0.0.1/agent.json',
    'https://2130706433/agent.json',
    'https://169.254.169.254/latest/meta-data',
    'https://192.168.1.1/agent.json',
    'https://[::1]/agent.json',
    'https://[::ffff:10.0.0.1]/agent.json',
    'https://[fd00::1]/agent.json',
    'http://example.com/agent.json',
    'file:///etc/passwd',
    'ftp://example.com/agent.json',
    'https://user:pw@example.com/agent.json',
    'https://example.com:8443/agent.json',
    'not a url',
  ])('refuses %s', async (url) => {
    expect(await safeUrl(url, publicDns)).toBe(false)
  })

  it('refuses a public name that resolves to a private address', async () => {
    expect(await safeUrl('https://evil.example/agent.json', async () => [{ address: '10.1.2.3', family: 4 }])).toBe(false)
    const mixed = async () => [{ address: '93.184.215.14', family: 4 }, { address: '::1', family: 6 }]
    expect(await safeUrl('https://evil.example/agent.json', mixed)).toBe(false)
  })

  it('allows https to a public host', async () => {
    expect(await safeUrl('https://agents.example/agent.json', publicDns)).toBe(true)
  })
})

describe('fetchRegistration', () => {
  const json = (body: unknown, init?: ResponseInit) => async () => Response.json(body, init)

  it('reads data: URIs, base64 or plain', async () => {
    const b64 = `data:application/json;base64,${Buffer.from('{"name":"Luna"}').toString('base64')}`
    expect(await fetchRegistration(b64)).toEqual({ name: 'Luna' })
    expect(await fetchRegistration(`data:application/json;charset=utf-8,${encodeURIComponent('{"name":"Luna"}')}`)).toEqual({ name: 'Luna' })
  })

  it('maps ipfs: to ipfs.io', async () => {
    const asked: string[] = []
    const out = await fetchRegistration('ipfs://bafyabc/agent.json', async (url) => (asked.push(String(url)), Response.json({ ok: 1 })), publicDns)
    expect([asked, out]).toEqual([['https://ipfs.io/ipfs/bafyabc/agent.json'], { ok: 1 }])
  })

  it('never fetches a refused URI', async () => {
    let fetched = false
    const spy = async () => ((fetched = true), Response.json({}))
    for (const uri of ['http://example.com/a.json', 'file:///etc/passwd', 'https://localhost/a.json', 'https://10.0.0.1/a.json']) {
      expect(await fetchRegistration(uri, spy, publicDns)).toBeNull()
    }
    expect(fetched).toBe(false)
  })

  it('checks every redirect hop', async () => {
    const hop = async () => new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/secret' } })
    expect(await fetchRegistration('https://agents.example/a.json', hop, publicDns)).toBeNull()
  })

  it('drops bodies over the size cap, errors and non-JSON', async () => {
    expect(await fetchRegistration('https://agents.example/a.json', async () => new Response('x'.repeat(100_001)), publicDns)).toBeNull()
    expect(await fetchRegistration('https://agents.example/a.json', json({}, { status: 500 }), publicDns)).toBeNull()
    expect(await fetchRegistration('https://agents.example/a.json', async () => new Response('<html>'), publicDns)).toBeNull()
  })
})

describe('profile', () => {
  const reads = {
    resolve: ([label]: readonly unknown[]) => (label === 'luna-trader' ? [W, true, 7n, true] : [zeroAddress, false, 0n, false]),
    check: () => [true, 'luna-trader', true, 7n, true, true],
    text: ([, key]: readonly unknown[]) => (key === 'url' ? 'https://luna.example' : ''),
    tokenURI: () => 'https://agents.example/7.json',
  }
  const logs = [log('Paid', { from: '0x1111111111111111111111111111111111111111', to: W, labelhash: '0x', amount: 1n, memo: '', fromHolder: true }, 3n)]

  it('joins name, agent registration (untrusted), records and receipts', async () => {
    const p = await profile('luna-trader', fakeDeps({ reads, logs }), async (uri) => ({ from: uri }))
    expect(p).toEqual({
      label: 'luna-trader',
      name: 'luna-trader.universe.eth',
      holder: W,
      verified: true,
      checkedIn: true,
      agent: { id: '7', stillControlled: true, tokenURI: 'https://agents.example/7.json', registration: { from: 'https://agents.example/7.json' }, untrusted: true },
      text: { description: '', url: 'https://luna.example', avatar: '', 'agent-card': '', x402: '' },
      receipts: { paymentsReceived: 1, distinctPayers: 1, distinctHolderPayers: 1 },
    })
  })

  it('404 for an unclaimed name, 400 for .ai', async () => {
    await expect(profile('nobody-here', fakeDeps({ reads }))).rejects.toMatchObject({ status: 404 })
    await expect(profile('luna.ai', fakeDeps({ reads }))).rejects.toMatchObject({ status: 400, message: AI_REFUSAL })
  })
})
