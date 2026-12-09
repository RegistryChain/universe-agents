import { zeroAddress } from 'viem'
import { describe, expect, it } from 'vitest'

import { fakeDeps, log } from './fake'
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
  const OWNER = '0x3333333333333333333333333333333333333333'
  const AGENT_WALLET = '0x4444444444444444444444444444444444444444'
  const reads = {
    resolve: ([handle]: readonly unknown[]) => (handle === 'luna' ? [W, true, 7n, true] : [zeroAddress, false, 0n, false]),
    ownerOfHandle: ([handle]: readonly unknown[]) => (handle === 'quiet' ? OWNER : zeroAddress),
    // As the contract answers: a wallet that has not claimed its page gets no handle, holder or not.
    check: ([wallet]: readonly unknown[]) => (wallet === W ? [true, 'luna', true, true, 7n, true, true] : [wallet === OWNER, '', false, false, 0n, false, false]),
    text: ([, key]: readonly unknown[]) => (key === 'url' ? 'https://luna.example' : ''),
    tokenURI: () => 'https://agents.example/7.json',
    getAgentWallet: () => AGENT_WALLET,
    ownerOf: () => W,
  }
  const logs = [log('Paid', { from: '0x1111111111111111111111111111111111111111', to: W, labelhash: '0x', amount: 1n, memo: '', fromHolder: true }, 3n)]
  const claimed = {
    handle: 'luna',
    registered: true,
    claimed: true,
    wallet: W,
    verified: true,
    checkedIn: true,
    // `wallet` is what the name resolves to: the agent's own wallet, or its owner when it has none.
    agent: { id: '7', wallet: AGENT_WALLET, owner: W, stillControlled: true, tokenURI: 'https://agents.example/7.json', registration: { from: 'https://agents.example/7.json' }, untrusted: true },
    text: { description: '', url: 'https://luna.example', avatar: '', 'agent-card': '', x402: '' },
    receipts: { paymentsReceived: 1, distinctPayers: 1, distinctHolderPayers: 1 },
  }

  it('a claimed page: wallet, agent registration (untrusted), records and receipts; by name or by wallet', async () => {
    const fetchJson = async (uri: string) => ({ from: uri })
    expect(await profile('Luna.ai', fakeDeps({ reads, logs }), fetchJson)).toEqual(claimed)
    expect(await profile(W.toLowerCase(), fakeDeps({ reads, logs }), fetchJson)).toEqual(claimed)
  })

  it('an unclaimed but registered name: the name only, never the wallet; and its wallet never gives the name', async () => {
    for (const input of ['quiet', 'quiet.ai']) {
      const p = await profile(input, fakeDeps({ reads }))
      expect(p).toEqual({ handle: 'quiet', registered: true, claimed: false })
      expect(JSON.stringify(p).toLowerCase()).not.toContain(OWNER.slice(2))
    }
    await expect(profile(OWNER, fakeDeps({ reads }))).rejects.toMatchObject({ status: 404, message: `${OWNER} has no claimed page here` })
  })

  it('404 for an unknown name or a wallet without one, 400 for a malformed name', async () => {
    await expect(profile('nobody', fakeDeps({ reads }))).rejects.toMatchObject({ status: 404, message: 'nobody.ai is not an Agent ID name' })
    await expect(profile('0x1111111111111111111111111111111111111111', fakeDeps({ reads }))).rejects.toMatchObject({ status: 404 })
    await expect(profile('luna-trader.eth', fakeDeps({ reads }))).rejects.toMatchObject({ status: 400 })
  })
})
