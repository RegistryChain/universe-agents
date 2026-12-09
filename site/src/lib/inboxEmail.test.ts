import { createHash, createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { zeroAddress } from 'viem'
import { blobPath, emailAgentId } from './inbox'
const mocks = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), put: vi.fn(), readContract: vi.fn(), fetch: vi.fn() }))
vi.mock('@vercel/blob', () => ({ list: mocks.list, get: mocks.get, put: mocks.put }))
vi.mock('@/lib/bsc/config', () => ({ CONTRACT: '0x3333333333333333333333333333333333333333', IDENTITY: '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432', client: { readContract: mocks.readContract } }))
import { POST } from '@/app/api/inbox/email/route'
import { resolveRecipient, webhookSigned } from './inboxStore'
const at = '2026-12-09T12:34:56.789Z', now = Date.parse(at), ts = Math.floor(now / 1000)
const holder = '0x1111111111111111111111111111111111111111'
const secret = `whsec_${Buffer.from('a test key, not a secret').toString('base64')}`
const sign = (body: string, time = ts, signingKey = secret) => `v1,${createHmac('sha256', Buffer.from(signingKey.slice(6), 'base64')).update(`msg_1.${time}.${body}`).digest('base64')}`
const emailId = '56761188-7520-42d8-8898-ff6fc54ce618'
const event = (to: string[]) => JSON.stringify({ type: 'email.received', data: { email_id: emailId, created_at: at, to } })
const request = (body: string, signature = sign(body)) => new Request('https://openagent.ing/api/inbox/email', { method: 'POST', body, headers: { 'svix-id': 'msg_1', 'svix-timestamp': String(ts), 'svix-signature': signature } })
const path = blobPath('42', at, createHash('sha256').update(emailId).digest('hex').slice(0, 8))
const metadata = (pathname = path, time = at) => ({ pathname, uploadedAt: new Date(time), size: 500 })
beforeEach(() => {
  vi.resetAllMocks(); vi.spyOn(Date, 'now').mockReturnValue(now)
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token'); vi.stubEnv('RESEND_API_KEY', 'test-api-key'); vi.stubEnv('RESEND_WEBHOOK_SECRET', secret)
  vi.stubGlobal('fetch', mocks.fetch)
  mocks.fetch.mockImplementation(async () => Response.json({ from: 'Ada <ada@example.com>', subject: 'Quote', text: 'How much for an audit?', message_id: '<email@example.com>', authentication: { dmarc: 'pass' } }))
  mocks.readContract.mockImplementation(({ functionName }) => Promise.resolve(functionName === 'resolve' ? [zeroAddress, false, 0n, false] : holder))
  mocks.list.mockResolvedValue({ blobs: [], hasMore: false }); mocks.put.mockResolvedValue({ url: 'must-not-leak' })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals() })
describe('mail recipients', () => {
  it('normalizes numeric addresses and rejects malformed addresses and other domains', async () => {
    expect(emailAgentId('00042@OpenAgent.ing')).toBe('42'); expect(await resolveRecipient('00042@OpenAgent.ing')).toBe('42'); expect(mocks.readContract).toHaveBeenCalledTimes(1)
    for (const bad of ['42@example.com', '42@openagent.ing.evil.com', '4 2@openagent.ing', '-1@openagent.ing', 'a'.repeat(255), 42, null]) expect(await resolveRecipient(bad)).toBeNull()
  })
  it('uses one resolve read for a claimed handle with a controlled linked agent', async () => {
    mocks.readContract.mockResolvedValue([holder, true, 42n, true]); expect(await resolveRecipient('Ada@OpenAgent.ing')).toBe('42')
    expect(mocks.readContract).toHaveBeenCalledTimes(1); expect(mocks.readContract).toHaveBeenCalledWith(expect.objectContaining({ functionName: 'resolve', args: ['ada'] }))
  })
  it('drops unclaimed names, names without linked agents and uncontrolled links', async () => {
    for (const result of [[zeroAddress, false, 0n, false], [holder, true, 0n, false], [holder, false, 42n, true]]) { mocks.readContract.mockResolvedValue(result); expect(await resolveRecipient('ada@openagent.ing')).toBeNull() }
    expect(mocks.readContract.mock.calls.every(([args]) => args.functionName === 'resolve')).toBe(true)
  })
})
describe('webhook signatures', () => {
  it('accepts Svix and one matching signature among several', () => {
    expect(webhookSigned(secret, 'msg_1', String(ts), sign('{"a":1}'), '{"a":1}', ts)).toBe(true)
    expect(webhookSigned(secret, 'msg_1', String(ts), `v1,AAAA ${sign('{"a":1}')}`, '{"a":1}', ts)).toBe(true)
  })
  it('refuses changed body, another key, stale time and missing headers', () => {
    expect(webhookSigned(secret, 'msg_1', String(ts), sign('{"a":1}'), '{"a":2}', ts)).toBe(false)
    expect(webhookSigned(secret, 'msg_1', String(ts), sign('{}', ts, `whsec_${Buffer.from('other').toString('base64')}`), '{}', ts)).toBe(false)
    expect(webhookSigned(secret, 'msg_1', String(ts), sign('{}'), '{}', ts + 301)).toBe(false)
    expect(webhookSigned(secret, 'msg_1', String(ts), '', '{}', ts)).toBe(false)
    expect(webhookSigned('', 'msg_1', String(ts), sign('{}'), '{}', ts)).toBe(false)
  })
})
describe('email webhook', () => {
  it('refuses unsigned, wrongly signed and oversized requests before any reads', async () => {
    expect((await POST(request(event(['42@openagent.ing']), 'v1,AAAA'))).status).toBe(401)
    expect((await POST(new Request('https://openagent.ing/api/inbox/email', { method: 'POST', body: event(['42@openagent.ing']) }))).status).toBe(401)
    expect((await POST(request('x'.repeat(65_537)))).status).toBe(401)
    expect(mocks.fetch).not.toHaveBeenCalled(); expect(mocks.readContract).not.toHaveBeenCalled(); expect(mocks.put).not.toHaveBeenCalled()
  })
  it('acknowledges and drops fetched email over the 1 MB read limit without storing it', async () => {
    mocks.fetch.mockResolvedValueOnce(new Response('x'.repeat(1_000_001)))
    const response = await POST(request(event(['42@openagent.ing'])))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, stored: 0 })
    expect(mocks.list).not.toHaveBeenCalled(); expect(mocks.put).not.toHaveBeenCalled()
  })
  it('stores inbound v2 once, using the same immutable path for retries', async () => {
    expect(await (await POST(request(event(['42@openagent.ing', 'someone@example.com'])))).json()).toEqual({ ok: true, stored: 1 })
    expect(mocks.readContract).toHaveBeenCalledTimes(1)
    expect(mocks.fetch).toHaveBeenCalledWith(`https://api.resend.com/emails/receiving/${emailId}`, expect.objectContaining({ headers: { Authorization: 'Bearer test-api-key' } }))
    expect(mocks.put).toHaveBeenCalledWith(path, expect.any(String), expect.objectContaining({ access: 'private', allowOverwrite: false }))
    expect(JSON.parse(mocks.put.mock.calls[0][1])).toEqual({ v: 2, at, dir: 'in', from: { address: 'ada@example.com', name: 'Ada' }, to: '42@openagent.ing', subject: 'Quote', text: 'How much for an audit?', links: [], otp: null, msgId: '<email@example.com>', dmarc: 'pass' })
    mocks.list.mockResolvedValue({ blobs: [metadata()], hasMore: false })
    expect(await (await POST(request(event(['42@openagent.ing'])))).json()).toEqual({ ok: true, stored: 1 }); expect(mocks.put).toHaveBeenCalledTimes(1)
  })
  it('handles concurrent immutable write collisions as a stored retry', async () => {
    mocks.put.mockRejectedValueOnce(new Error('already exists'))
    mocks.list.mockResolvedValueOnce({ blobs: [], hasMore: false }).mockResolvedValueOnce({ blobs: [metadata()], hasMore: false })
    expect(await (await POST(request(event(['42@openagent.ing'])))).json()).toEqual({ ok: true, stored: 1 })
  })
  it('delivers claimed aliases and bounds chain reads to the first 3 recipients', async () => {
    mocks.readContract.mockImplementation(({ args }) => Promise.resolve(args[0] === 'ada' ? [holder, true, 42n, true] : [zeroAddress, false, 0n, false]))
    expect(await (await POST(request(event(['unclaimed@openagent.ing', 'ada@openagent.ing', 'unlinked@openagent.ing', 'extra@openagent.ing'])))).json()).toEqual({ ok: true, stored: 1 })
    expect(mocks.readContract).toHaveBeenCalledTimes(3); expect(JSON.parse(mocks.put.mock.calls[0][1]).to).toBe('ada@openagent.ing')
  })
  it('stores HTML-only mail as text, links and OTP, dropping attachments', async () => {
    mocks.fetch.mockResolvedValueOnce(Response.json({ from: 'ada@example.com', subject: 'Verification', html: '<p>Your code: <b>123456</b></p><a href="https://example.com">Visit</a><script>bad()</script>', attachments: [{ filename: 'bad.html' }] }))
    expect((await POST(request(event(['42@openagent.ing'])))).status).toBe(200)
    const stored = JSON.parse(mocks.put.mock.calls[0][1]); expect(stored.otp.code).toBe('123456'); expect(stored.links).toEqual(['https://example.com'])
    expect(stored.text).not.toMatch(/<|bad/); expect(stored).not.toHaveProperty('html'); expect(stored).not.toHaveProperty('attachments')
  })
  it('drops missing agents, unclaimed names and unrelated events without fetching mail', async () => {
    expect(await (await POST(request(event(['unclaimed@openagent.ing'])))).json()).toEqual({ ok: true, stored: 0 })
    mocks.readContract.mockResolvedValue(zeroAddress); expect(await (await POST(request(event(['42@openagent.ing'])))).json()).toEqual({ ok: true, stored: 0 })
    expect(await (await POST(request(JSON.stringify({ type: 'email.sent', data: {} })))).json()).toEqual({ ok: true, stored: 0 }); expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it('keeps inbound per-inbox and whole-store caps', async () => {
    for (const blobs of [Array(10).fill(metadata()), Array(200).fill(metadata(path, '2026-12-08T00:00:00.000Z')), Array(1000).fill(metadata('inbox/7/20261209T123456789Z-00000000.json'))]) {
      mocks.list.mockResolvedValue({ blobs: blobs.map((blob) => ({ ...blob, pathname: blob.pathname.replace('123456789Z-', '123456788Z-') })), hasMore: false })
      expect(await (await POST(request(event(['42@openagent.ing'])))).json()).toEqual({ ok: true, stored: 0 })
    }
    expect(mocks.put).not.toHaveBeenCalled()
  })
  it('retries provider or store failures, bounds provider JSON and hides diagnostics', async () => {
    mocks.fetch.mockResolvedValueOnce(new Response('api-key secret', { status: 500 }))
    let response = await POST(request(event(['42@openagent.ing']))); expect(response.status).toBe(503); expect(await response.text()).not.toContain('api-key secret')
    mocks.put.mockRejectedValueOnce(new Error('store secret')); response = await POST(request(event(['42@openagent.ing']))); expect(response.status).toBe(503); expect(await response.text()).not.toContain('store secret')
    vi.stubEnv('RESEND_WEBHOOK_SECRET', ''); expect((await POST(request(event(['42@openagent.ing'])))).status).toBe(503)
  })
})
