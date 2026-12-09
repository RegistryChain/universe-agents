import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keccak256, toBytes, zeroAddress } from 'viem'
import { agentIdOk, blobPath, cleanText, emailToMessage, extractOtp, freshEnough, messageKeyOk, overLimit, parseStored, readChallenge, replyChallenge, stripQuoted } from './inbox'

const address = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd'
const other = '0x2222222222222222222222222222222222222222'
const at = '2026-12-09T12:34:56.789Z', now = Date.parse(at), ts = Math.floor(now / 1000)
const key = '20261209T123456789Z-12345678.json'
const message = () => ({ v: 2, at, ...emailToMessage({ from: 'Ada <ada@example.com>', to: '42@openagent.ing', subject: 'Quote', text: 'Hello', dmarc: 'pass', message_id: '<email@example.com>' }) })

describe('v2 mail helpers', () => {
  it('cleans controls and hidden characters, preserving body newlines and Unicode', () => {
    expect(cleanText('  مرحبا\r\nthere\u0000\u200b\u202e!', 100, true)).toBe('مرحبا\nthere !')
    expect(cleanText('Ada\nLovelace\ufe0f', 120)).toBe('Ada Lovelace')
    expect(cleanText('a😀', 2)).toBe('a')
    const parsed = parseStored({ ...message(), text: `x${'y'.repeat(21_000)}\u0000`, subject: 's'.repeat(400), from: { address: 'ada@example.com', name: 'n'.repeat(130) } })!
    expect(parsed.text).toHaveLength(20_000); expect(parsed.subject).toHaveLength(300); expect(parsed.from.name).toHaveLength(120)
    expect(parseStored({ v: 1, at, from: 'Ada', message: 'legacy' })).toBeNull()
    for (const value of [null, [], { ...message(), at: 'invalid' }, { ...message(), dir: 'sideways' }, { ...message(), from: null }]) expect(parseStored(value)).toBeNull()
  })
  it('derives HTML-only text with bounded formatting and no attachments and retains only bounded HTTP links', () => {
    const mail = emailToMessage({ from: '"Ada" <ada@example.com>', html: '<style>bad</style><script>bad()</script><p>Your code: <b>123456</b></p><a href="https://example.com/a?x=1&amp;y=2">Visit</a>', to: '42@openagent.ing' })
    expect(mail.text).toContain('Your code: 123456'); expect(mail.text).not.toMatch(/bad|<|>/)
    expect(mail.otp?.code).toBe('123456'); expect(mail.from).toEqual({ name: 'Ada', address: 'ada@example.com' })
    expect(mail).toHaveProperty('html'); expect(mail).not.toHaveProperty('attachments')
    const parsed = parseStored({ ...message(), links: ['javascript:alert(1)', 'data:text/html,bad', 'https://example.com', 'http://example.com', `https://example.com/${'x'.repeat(500)}`, ...Array.from({ length: 60 }, (_, i) => `https://example.com/${i}`)] })!
    expect(parsed.links).toHaveLength(50); expect(parsed.links.every((link) => /^https?:/.test(link) && link.length <= 500)).toBe(true)
    expect(emailToMessage({ from: 'ada\u200b@example.com' }).from.address).toBe('')
  })
  it('finds likely OTPs while ignoring years, dashed identifiers and quoted history', () => {
    expect(extractOtp('Verification code 876543', 'Reference 1234')?.code).toBe('876543')
    expect(extractOtp('', 'Your OTP: AB12CD')?.code).toBe('AB12CD')
    expect(extractOtp('', 'Copyright 2026. ID HH-E81RTM.')).toBeNull()
    expect(extractOtp('Re: Code 123456', 'Thanks!\n> Your code is 123456')).toBeNull()
    expect(extractOtp('', 'Hi\nOn Tuesday, Ada wrote:\nYour code 123456')).toBeNull()
    expect(stripQuoted('Hi\n--- Original Message\nCode 123456')).toBe('Hi')
    expect(extractOtp('', 'Verification code 123456')!.confidence).toBeGreaterThan(0.9)
  })
  it('validates both strict filename forms and canonical agent IDs', () => {
    expect(blobPath('00042', at, 'aB0123cd')).toBe('inbox/42/20261209T123456789Z-ab0123cd.json')
    expect(blobPath('42', at, '12345678', 'out')).toBe(`inbox/42/${key.replace('.json', '.out.json')}`)
    expect(messageKeyOk(key)).toBe(true); expect(messageKeyOk(key.replace('.json', '.out.json'))).toBe(true)
    for (const value of ['../'+key, key+'\n', '20260230T123456789Z-12345678.json', '1.json']) expect(messageKeyOk(value)).toBe(false)
    for (const id of ['', '-1', '1\n', '../1', '1234567890123', 42, null]) expect(agentIdOk(id)).toBe(false)
    expect(() => blobPath('42', '2026-02-30T12:34:56.789Z', '12345678')).toThrow()
    expect(() => blobPath('42', at, '12345678\n')).toThrow()
  })
  it('uses both exact challenge texts and binds replies to the exact UTF-8 text', () => {
    expect(readChallenge('42', address, ts)).toBe(`Open Agent inbox\nAgent #42\nWallet ${address}\nTime ${ts}`)
    expect(replyChallenge('42', address, ts, key, 'مرحبا')).toBe(`Open Agent mail\nAgent #42\nWallet ${address}\nTime ${ts}\nReply to ${key}\nBody ${keccak256(toBytes('مرحبا'))}`)
    expect(replyChallenge('42', address, ts, key, 'Hi')).not.toBe(replyChallenge('42', address, ts, key, 'Hi '))
    expect(() => readChallenge('42\n', address, ts)).toThrow(); expect(() => replyChallenge('42', address, ts, '../bad', 'Hi')).toThrow()
    expect(freshEnough(ts - 300, ts)).toBe(true); expect(freshEnough(ts + 300, ts)).toBe(true); expect(freshEnough(ts - 301, ts)).toBe(false)
    for (const n of [NaN, Infinity, -1, 1.5]) expect(freshEnough(n, ts)).toBe(false)
  })
  it('enforces inbound count and recent quotas, failing closed on invalid times', () => {
    expect(overLimit(Array(199).fill(now - 600_001), now)).toBe(false)
    expect(overLimit(Array(200).fill(now - 600_001), now)).toBe(true)
    expect(overLimit(Array(10).fill(now - 600_000), now)).toBe(true)
    expect(overLimit(Array(9).fill(now), now)).toBe(false)
    expect(overLimit([NaN], now)).toBe(true)
  })
})

const mocks = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), put: vi.fn(), readContract: vi.fn(), verifyMessage: vi.fn(), fetch: vi.fn() }))
vi.mock('@vercel/blob', () => ({ list: mocks.list, get: mocks.get, put: mocks.put }))
vi.mock('@/lib/bsc/config', () => ({ CONTRACT: '0x3333333333333333333333333333333333333333', IDENTITY: '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432', client: { readContract: mocks.readContract, verifyMessage: mocks.verifyMessage } }))
import { GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS } from '@/app/api/inbox/[id]/route'
import { POST as REPLY } from '@/app/api/inbox/[id]/reply/route'

const context = (id = '42') => ({ params: Promise.resolve({ id }) })
const signed = (extra: Record<string, string> = {}) => new Request(`https://openagent.ing/api/inbox/42?${new URLSearchParams({ address, ts: String(ts), sig: '0x1234', ...extra })}`)
const metadata = (id = '42', time = at, dir: 'in' | 'out' = 'in') => ({ pathname: blobPath(id, time, '12345678', dir), uploadedAt: new Date(time), size: 500, url: 'must-not-leak' })
const requestReply = (extra: Record<string, unknown> = {}) => new Request('https://openagent.ing/api/inbox/42/reply', { method: 'POST', body: JSON.stringify({ address, ts, sig: '0x1234', key, text: 'Thanks for the quote.', ...extra }) })
beforeEach(() => {
  vi.resetAllMocks(); vi.spyOn(Date, 'now').mockReturnValue(now)
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token'); vi.stubEnv('RESEND_API_KEY', 'test-api-key'); vi.stubGlobal('fetch', mocks.fetch)
  mocks.readContract.mockResolvedValue(address); mocks.verifyMessage.mockResolvedValue(true)
  mocks.list.mockResolvedValue({ blobs: [], hasMore: false }); mocks.put.mockResolvedValue({ url: 'must-not-leak' })
  mocks.get.mockImplementation(async () => ({ statusCode: 200, stream: new Response(JSON.stringify(message())).body }))
  mocks.fetch.mockImplementation(async () => Response.json({ id: 'sent-id' }))
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('signed mailbox reads', () => {
  it('removes public delivery and allows only GET and signed DELETE', () => {
    for (const method of [POST, PUT, PATCH, HEAD, OPTIONS]) {
      const response = method(); expect(response.status).toBe(405); expect(response.headers.get('allow')).toBe('GET, DELETE'); expect(response.headers.get('cache-control')).toBe('no-store')
    }
  })
  it('refuses missing, stale, malformed and duplicate auth before storage', async () => {
    for (const request of [new Request('https://openagent.ing/api/inbox/42'), signed({ ts: String(ts - 301) }), signed({ sig: 'bad' }), signed({ address: zeroAddress }), new Request(signed().url + '&ts=1')]) expect((await GET(request, context())).status).toBe(401)
    mocks.verifyMessage.mockResolvedValue(false); expect((await GET(signed(), context())).status).toBe(401)
    expect(mocks.list).not.toHaveBeenCalled(); expect(mocks.readContract).not.toHaveBeenCalled()
  })
  it('checks current owner or agent wallet and refuses a previous owner', async () => {
    mocks.readContract.mockImplementation(({ functionName }) => Promise.resolve(functionName === 'ownerOf' ? other : address))
    expect((await GET(signed(), context())).status).toBe(200)
    expect(mocks.verifyMessage).toHaveBeenCalledWith({ address, message: readChallenge('42', address, ts), signature: '0x1234' })
    mocks.readContract.mockResolvedValue(other); mocks.list.mockClear()
    expect((await GET(signed(), context())).status).toBe(403); expect(mocks.list).not.toHaveBeenCalled()
    mocks.readContract.mockImplementation(({ functionName }) => Promise.resolve(functionName === 'ownerOf' ? zeroAddress : address))
    expect((await GET(signed(), context())).status).toBe(403)
  })
  it('returns at most 50 sequential bounded reads, newest first, with no storage URLs or msgId', async () => {
    const blobs = Array.from({ length: 51 }, (_, i) => metadata('42', new Date(now - i * 1000).toISOString())).reverse()
    mocks.list.mockResolvedValue({ blobs, hasMore: false })
    let active = 0, max = 0
    mocks.get.mockImplementation(async (path: string) => {
      active++; max = Math.max(max, active); await Promise.resolve(); active--
      return { statusCode: 200, stream: new Response(JSON.stringify({ ...message(), at: blobs.find((b) => b.pathname === path)!.uploadedAt.toISOString() })).body }
    })
    const response = await GET(signed(), context()); const body = await response.json()
    expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('no-store')
    expect(body.messages).toHaveLength(50); expect(body.messages[0]).toMatchObject({ key, at, dir: 'in', from: { name: 'Ada', address: 'ada@example.com' } })
    expect(body.messages[49].at).toBe(new Date(now - 49_000).toISOString()); expect(max).toBe(1); expect(mocks.get).toHaveBeenCalledTimes(50)
    expect(JSON.stringify(body)).not.toMatch(/must-not-leak|msgId|"v":/)
  })
  it('filters folders before reading and skips v1', async () => {
    mocks.list.mockResolvedValue({ blobs: [metadata(), metadata('42', at, 'out')], hasMore: false })
    mocks.get.mockImplementation(async (path: string) => ({ statusCode: 200, stream: new Response(JSON.stringify(path.endsWith('.out.json') ? { ...message(), dir: 'out' } : { v: 1, at, from: 'Ada', message: 'old' })).body }))
    expect((await (await GET(signed(), context())).json()).messages).toEqual([])
    const sent = await (await GET(signed({ folder: 'sent' }), context())).json()
    expect(sent.messages).toHaveLength(1); expect(sent.messages[0].dir).toBe('out')
    expect((await GET(signed({ folder: '../other' }), context())).status).toBe(400)
  })
  it('fails closed on incomplete listings and hides failures', async () => {
    mocks.list.mockResolvedValue({ blobs: [], hasMore: true }); expect((await GET(signed(), context())).status).toBe(429)
    mocks.list.mockRejectedValue(new Error('secret storage URL')); const response = await GET(signed(), context()); expect(await response.text()).not.toContain('secret storage URL')
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', ''); expect((await GET(signed(), context())).status).toBe(503)
  })
})

describe('reply-only outbound email', () => {
  it('verifies the exact reply challenge and sends only to the verified original sender, saving a v2 sent copy', async () => {
    const response = await REPLY(requestReply(), context()); expect(response.status).toBe(200)
    expect(mocks.verifyMessage).toHaveBeenCalledWith({ address, message: replyChallenge('42', address, ts, key, 'Thanks for the quote.'), signature: '0x1234' })
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
    const [url, init] = mocks.fetch.mock.calls[0]
    expect(url).toBe('https://api.resend.com/emails')
    expect(JSON.parse(init.body)).toEqual({ from: 'Agent #42 <42@openagent.ing>', to: ['ada@example.com'], subject: 'Re: Quote', text: 'Thanks for the quote.\n\nSent by agent #42 through Open Agent · https://openagent.ing/agent/42', headers: { 'In-Reply-To': '<email@example.com>', References: '<email@example.com>' } })
    expect(init.signal).toBeInstanceOf(AbortSignal)
    const [path, stored, options] = mocks.put.mock.calls[0]
    expect(path).toMatch(/^inbox\/42\/\d{8}T\d{9}Z-[a-f0-9]{8}\.out\.json$/)
    expect(JSON.parse(stored)).toMatchObject({ v: 2, dir: 'out', from: { address: '42@openagent.ing', name: 'Agent #42' }, to: 'ada@example.com', subject: 'Re: Quote', otp: null })
    expect(options).toMatchObject({ access: 'private', allowOverwrite: false })
    expect(await response.text()).not.toMatch(/test-api-key|must-not-leak/)
  })
  it('rejects stale time, incorrect signature and wrong wallet before reading mail', async () => {
    expect((await REPLY(requestReply({ ts: ts - 301 }), context())).status).toBe(401)
    mocks.verifyMessage.mockResolvedValue(false); expect((await REPLY(requestReply(), context())).status).toBe(401)
    mocks.verifyMessage.mockResolvedValue(true); mocks.readContract.mockResolvedValue(other)
    expect((await REPLY(requestReply(), context())).status).toBe(403)
    expect(mocks.get).not.toHaveBeenCalled(); expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it('refuses missing, outbound, cross-agent and unverified originals', async () => {
    expect((await REPLY(requestReply({ key: key.replace('.json', '.out.json') }), context())).status).toBe(400)
    expect((await REPLY(requestReply({ key: '../7/'+key }), context())).status).toBe(400)
    mocks.get.mockResolvedValueOnce(null); expect((await REPLY(requestReply(), context())).status).toBe(404)
    for (const dmarc of ['fail', '', 'none', 'pa\u200bss', 'PASS', 'pass\n']) {
      mocks.get.mockResolvedValueOnce({ statusCode: 200, stream: new Response(JSON.stringify({ ...message(), dmarc })).body })
      expect((await REPLY(requestReply(), context())).status).toBe(403)
    }
    mocks.get.mockResolvedValueOnce({ statusCode: 200, stream: new Response(JSON.stringify({ ...message(), dir: 'out' })).body })
    expect((await REPLY(requestReply(), context())).status).toBe(404)
    expect(mocks.fetch).not.toHaveBeenCalled()
    expect(mocks.get).toHaveBeenCalledWith(`inbox/42/${key}`, { access: 'private', token: 'test-token' })
  })
  it('refuses bad JSON, added recipients, blank text and oversized bodies before auth', async () => {
    for (const extra of [{ to: 'evil@example.com' }, { text: 'x'.repeat(5_001) }, { text: ' \u200b ' }]) expect((await REPLY(requestReply(extra), context())).status).toBe(400)
    expect((await REPLY(requestReply({ text: '界'.repeat(6_000) }), context())).status).toBe(413)
    expect((await REPLY(new Request('https://openagent.ing', { method: 'POST', body: '{' }), context())).status).toBe(400)
    expect(mocks.verifyMessage).not.toHaveBeenCalled()
  })
  it('enforces agent and global rolling 24h limits using filenames without opening sent copies', async () => {
    mocks.list.mockResolvedValue({ blobs: Array.from({ length: 5 }, (_, i) => ({ ...metadata('42', at, 'out'), pathname: metadata('42', at, 'out').pathname.replace('-12345678.', `-${i.toString(16).padStart(8, '0')}.`) })), hasMore: false })
    expect((await REPLY(requestReply(), context())).status).toBe(429)
    mocks.list.mockResolvedValue({ blobs: Array.from({ length: 50 }, (_, i) => ({ ...metadata('7', at, 'out'), pathname: metadata('7', at, 'out').pathname.replace('-12345678.', `-${i.toString(16).padStart(8, '0')}.`) })), hasMore: false })
    expect((await REPLY(requestReply(), context())).status).toBe(429)
    expect(mocks.fetch).not.toHaveBeenCalled()
    mocks.list.mockResolvedValue({ blobs: Array(50).fill(metadata('7', new Date(now - 86_400_001).toISOString(), 'out')), hasMore: false })
    expect((await REPLY(requestReply(), context())).status).toBe(200)
    expect(mocks.get).toHaveBeenCalledTimes(3)
  })
  it('does not save a sent copy when Resend fails', async () => {
    mocks.fetch.mockResolvedValueOnce(new Response('secret diagnostic', { status: 500 }))
    const response = await REPLY(requestReply(), context()); expect(response.status).toBe(502); expect(await response.text()).not.toContain('secret diagnostic')
    mocks.fetch.mockRejectedValueOnce(new Error('test-api-key')); expect((await REPLY(requestReply(), context())).status).toBe(502)
    expect(mocks.put).not.toHaveBeenCalled()
  })
  it('avoids doubled Re, cleans text and omits absent threading headers', async () => {
    mocks.get.mockResolvedValueOnce({ statusCode: 200, stream: new Response(JSON.stringify({ ...message(), subject: 'Re: RE: Quote', msgId: '' })).body })
    expect((await REPLY(requestReply({ text: ' Thanks\u200b\r\nthere\u0000 ' }), context())).status).toBe(200)
    const sent = JSON.parse(mocks.fetch.mock.calls[0][1].body)
    expect(sent.subject).toBe('Re: Quote'); expect(sent.text).toMatch(/^Thanks\nthere\n\nSent by agent/); expect(sent.headers).toBeUndefined()
  })
  it('reuses a deterministic sent path and never sends a stored signed request twice', async () => {
    expect((await REPLY(requestReply(), context())).status).toBe(200)
    const path = mocks.put.mock.calls[0][0]
    mocks.list.mockResolvedValue({ blobs: [{ ...metadata('42', at, 'out'), pathname: path }], hasMore: false })
    expect(await (await REPLY(requestReply(), context())).json()).toEqual({ ok: true })
    expect(mocks.fetch).toHaveBeenCalledTimes(1); expect(mocks.put).toHaveBeenCalledTimes(1)
  })
})
