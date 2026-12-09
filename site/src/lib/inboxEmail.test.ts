import { createHash, createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emailAgentId, emailToMessage } from './inbox'

const mocks = vi.hoisted(() => ({ list: vi.fn(), put: vi.fn(), readContract: vi.fn() }))
vi.mock('@vercel/blob', () => ({ list: mocks.list, put: mocks.put }))
vi.mock('@/lib/bsc/config', () => ({ IDENTITY: '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432', client: { readContract: mocks.readContract } }))
import { POST } from '@/app/api/inbox/email/route'
import { webhookSigned } from './inboxStore'

const at = '2026-12-09T12:34:56.789Z'
const now = Date.parse(at)
const secret = `whsec_${Buffer.from('a test key, not a secret').toString('base64')}`
const sign = (body: string, ts = Math.floor(now / 1000), key = secret) =>
  `v1,${createHmac('sha256', Buffer.from(key.slice(6), 'base64')).update(`msg_1.${ts}.${body}`).digest('base64')}`

describe('email addresses and text', () => {
  it('only an agent number is an address', () => {
    expect(emailAgentId('00042@OpenAgent.ing')).toBe('42')
    for (const bad of ['kutaibah@openagent.ing', '42@example.com', '42@openagent.ing.evil.com', '4 2@openagent.ing', '-1@openagent.ing', '1234567890123@openagent.ing', 42, null]) {
      expect(emailAgentId(bad)).toBeNull()
    }
  })
  it('keeps subject and plain text, removes hidden characters, and marks an unproven sender', () => {
    expect(emailToMessage({ from: 'ada@example.com', subject: 'Quote‮', text: 'Hello\r\nthere\u0000​!', dmarc: 'fail' })).toEqual({
      from: 'ada@example.com · by email, sender not verified', message: 'Subject: Quote\n\nHello\nthere !',
    })
    expect(emailToMessage({ from: 'ada@example.com', subject: 'Hi', text: 'A real question.', dmarc: 'pass' })).toMatchObject({ from: 'ada@example.com · by email' })
  })
  it('never fails on an empty, html-only or very long email', () => {
    expect(emailToMessage({})).toEqual({ from: 'unknown sender · by email, sender not verified', message: 'Subject: (no subject)\n\n(This email has no plain text part. HTML and attachments are not kept.)' })
    const long = emailToMessage({ from: 'a'.repeat(500), subject: 's'.repeat(500), text: `${'x'.repeat(1_788)}😀😀` })
    expect('error' in long).toBe(false)
    if (!('error' in long)) { expect(long.message.length).toBeLessThanOrEqual(2_000); expect(long.from.length).toBeLessThanOrEqual(120) }
  })
})

describe('webhook signature', () => {
  const ts = String(Math.floor(now / 1000))
  it('accepts the Svix scheme and one match among several entries', () => {
    expect(webhookSigned(secret, 'msg_1', ts, sign('{"a":1}'), '{"a":1}', now / 1000)).toBe(true)
    expect(webhookSigned(secret, 'msg_1', ts, `v1,AAAA ${sign('{"a":1}')}`, '{"a":1}', now / 1000)).toBe(true)
  })
  it('refuses a changed body, another key, an old time and a missing header', () => {
    expect(webhookSigned(secret, 'msg_1', ts, sign('{"a":1}'), '{"a":2}', now / 1000)).toBe(false)
    expect(webhookSigned(secret, 'msg_1', ts, sign('{"a":1}', Number(ts), `whsec_${Buffer.from('other').toString('base64')}`), '{"a":1}', now / 1000)).toBe(false)
    expect(webhookSigned(secret, 'msg_1', ts, sign('{"a":1}'), '{"a":1}', now / 1000 + 301)).toBe(false)
    expect(webhookSigned(secret, 'msg_1', ts, '', '{"a":1}', now / 1000)).toBe(false)
    expect(webhookSigned('', 'msg_1', ts, sign('{"a":1}'), '{"a":1}', now / 1000)).toBe(false)
  })
})

describe('email webhook with mocked chain, storage and Resend', () => {
  const emailId = '56761188-7520-42d8-8898-ff6fc54ce618'
  const event = (to: string[]) => JSON.stringify({ type: 'email.received', created_at: at, data: { email_id: emailId, created_at: at, from: 'ada@example.com', to, subject: 'Quote' } })
  const request = (body: string, signature = sign(body)) => new Request('https://openagent.ing/api/inbox/email', {
    method: 'POST', body, headers: { 'svix-id': 'msg_1', 'svix-timestamp': String(Math.floor(now / 1000)), 'svix-signature': signature },
  })
  const path = `inbox/42/20261209T123456789Z-${createHash('sha256').update(emailId).digest('hex').slice(0, 8)}.json`
  const fetchMock = vi.fn()
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token-not-a-secret'); vi.stubEnv('RESEND_API_KEY', 'test-key-not-a-secret'); vi.stubEnv('RESEND_WEBHOOK_SECRET', secret)
    vi.spyOn(Date, 'now').mockReturnValue(now)
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockImplementation(async () => Response.json({ from: 'ada@example.com', subject: 'Quote', text: 'How much for an audit?', authentication: { spf: 'pass', dkim: 'pass', dmarc: 'pass' } }))
    mocks.readContract.mockResolvedValue('0x1111111111111111111111111111111111111111')
    mocks.list.mockResolvedValue({ blobs: [], hasMore: false })
    mocks.put.mockResolvedValue({ url: 'must-not-leak' })
  })
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals() })

  it('refuses an unsigned or wrongly signed call before reading anything', async () => {
    expect((await POST(request(event(['42@openagent.ing']), 'v1,AAAA'))).status).toBe(401)
    expect((await POST(new Request('https://openagent.ing/api/inbox/email', { method: 'POST', body: event(['42@openagent.ing']) }))).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(mocks.put).not.toHaveBeenCalled()
  })
  it('stores a signed email in the inbox of the agent it was sent to, once', async () => {
    const response = await POST(request(event(['42@openagent.ing', 'someone@example.com'])))
    expect(await response.json()).toEqual({ ok: true, stored: 1 })
    expect(fetchMock).toHaveBeenCalledWith(`https://api.resend.com/emails/receiving/${emailId}`, expect.objectContaining({ headers: { Authorization: 'Bearer test-key-not-a-secret' } }))
    expect(mocks.put).toHaveBeenCalledWith(path, JSON.stringify({ v: 1, at, from: 'ada@example.com · by email', message: 'Subject: Quote\n\nHow much for an audit?' }), expect.objectContaining({ access: 'private', allowOverwrite: false }))
    // The same email delivered again finds its own file and stores nothing new.
    mocks.put.mockClear()
    mocks.list.mockResolvedValue({ blobs: [{ pathname: path, uploadedAt: new Date(now) }], hasMore: false })
    expect(await (await POST(request(event(['42@openagent.ing'])))).json()).toEqual({ ok: true, stored: 1 })
    expect(mocks.put).not.toHaveBeenCalled()
  })
  it('drops mail that is not for an agent number, and other event types, without reading it', async () => {
    expect(await (await POST(request(event(['hello@openagent.ing'])))).json()).toEqual({ ok: true, stored: 0 })
    const other = JSON.stringify({ type: 'email.sent', data: { email_id: emailId } })
    expect(await (await POST(request(other))).json()).toEqual({ ok: true, stored: 0 })
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('asks for a retry when Resend or storage fails, and drops mail for an unknown agent', async () => {
    fetchMock.mockResolvedValueOnce(new Response('down', { status: 500 }))
    expect((await POST(request(event(['42@openagent.ing'])))).status).toBe(503)
    mocks.put.mockRejectedValueOnce(new Error('storage down'))
    expect((await POST(request(event(['42@openagent.ing'])))).status).toBe(503)
    mocks.readContract.mockResolvedValue('0x0000000000000000000000000000000000000000')
    expect(await (await POST(request(event(['42@openagent.ing'])))).json()).toEqual({ ok: true, stored: 0 })
  })
  it('answers 503 when email is not set up', async () => {
    vi.stubEnv('RESEND_WEBHOOK_SECRET', '')
    expect((await POST(request(event(['42@openagent.ing'])))).status).toBe(503)
  })
})
