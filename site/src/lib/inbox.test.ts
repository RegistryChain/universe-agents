import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentIdOk, blobPath, freshEnough, overLimit, parseMessage, readChallenge } from './inbox'

const address = '0xABCDEFabcdefABCDEFabcdefABCDEFabcdefABCD'
const at = '2026-12-09T12:34:56.789Z'
const now = Date.parse(at)

describe('parseMessage', () => {
  it('trims text and keeps line breaks and international text', () => {
    expect(parseMessage({ message: '  Hello there!\nمرحبا بك  ', from: '  Ada  ', website: '' })).toEqual({ from: 'Ada', message: 'Hello there!\nمرحبا بك' })
    expect(parseMessage({ message: 'Hello there!' })).toEqual({ from: '', message: 'Hello there!' })
    expect(parseMessage({ message: '12345\r\n67890', from: '<b>Ada</b>' })).toEqual({ from: '<b>Ada</b>', message: '12345\r\n67890' })
  })
  it.each([null, undefined, 1, true, 'Hello there!', [], new Date(), { message: 22 }, { message: null }, {}, { message: 'Hello there!', from: null }, { message: 'Hello there!', from: undefined }])('rejects a non-message: %j', (value) => {
    expect(parseMessage(value)).toHaveProperty('error')
  })
  it('rejects unknown, inherited, accessor and symbol fields', () => {
    expect(parseMessage({ message: 'Hello there!', admin: true })).toHaveProperty('error')
    expect(parseMessage(JSON.parse('{"message":"Hello there!","__proto__":{}}'))).toHaveProperty('error')
    expect(parseMessage(Object.create({ message: 'Hello there!' }))).toHaveProperty('error')
    expect(parseMessage({ get message() { throw new Error('must not run') } })).toHaveProperty('error')
    expect(parseMessage({ message: 'Hello there!', [Symbol('hidden')]: 1 })).toHaveProperty('error')
    expect(parseMessage(new Proxy({}, { ownKeys() { throw new Error('hostile') } }))).toHaveProperty('error')
  })
  it.each(['spam.example', ' ', null, false, 0, undefined])('rejects a nonempty or nonstring honeypot: %j', (website) => {
    expect(parseMessage({ message: 'Hello there!', website })).toHaveProperty('error')
  })
  it.each(['\0', '\t', '\x7f', '\x85', '\u200b', '\u200e', '\u202e', '\u2060', '\ufeff', '\u034f', '\u2800', '\ud800', '\ufe0f', '\u2028'])('rejects controls and invisible characters: %j', (character) => {
    expect(parseMessage({ message: `${character}Hello there!` })).toHaveProperty('error')
    expect(parseMessage({ message: 'Hello there!', from: `Ada${character}` })).toHaveProperty('error')
  })
  it('allows line breaks only in the message', () => {
    expect(parseMessage({ message: 'Hello there!', from: 'Ada\nLovelace' })).toHaveProperty('error')
    expect(parseMessage({ message: 'Hello there!', from: 'Ada\rLovelace' })).toHaveProperty('error')
  })
  it('enforces trimmed message and From length boundaries', () => {
    expect(parseMessage({ message: ' 123456789 ' })).toHaveProperty('error')
    expect(parseMessage({ message: ' 1234567890 ' })).not.toHaveProperty('error')
    expect(parseMessage({ message: 'x'.repeat(2_000), from: 'a'.repeat(120) })).not.toHaveProperty('error')
    expect(parseMessage({ message: 'x'.repeat(2_001) })).toHaveProperty('error')
    expect(parseMessage({ message: 'Hello there!', from: 'a'.repeat(121) })).toHaveProperty('error')
    expect(parseMessage({ message: 'Hello there!', from: ' '.repeat(121) })).toHaveProperty('error')
  })
})

describe('agent numbers and paths', () => {
  it.each(['0', '1', '00042', '123456789012'])('accepts digits: %s', (id) => expect(agentIdOk(id)).toBe(true))
  it.each(['', '1234567890123', '-1', '1.0', '1e2', ' 1', '1\n', '../1', '١', 1, null, {}, undefined])('rejects an invalid number: %j', (id) => expect(agentIdOk(id)).toBe(false))
  it('builds a stable safe path, normalizing leading zeros', () => {
    expect(blobPath('00042', at, 'aB0123cd')).toBe('inbox/42/20261209T123456789Z-ab0123cd.json')
  })
  it.each([
    ['../42', at, '12345678'], ['42', 'not a date', '12345678'], ['42', '2026-02-30T12:34:56.789Z', '12345678'],
    ['42', at, '../oops!'], ['42', at, '1234567'], ['42', at, '123456789'], ['42', at, '12345678\n'],
  ])('rejects unsafe path parts', (id, time, random) => expect(() => blobPath(id, time, random)).toThrow())
})

describe('owner challenge and freshness', () => {
  it('uses exactly the documented text and lowercase wallet', () => {
    expect(readChallenge('42', address, 1234567890)).toBe('Open Agent inbox\nAgent #42\nWallet 0xabcdefabcdefabcdefabcdefabcdefabcdefabcd\nTime 1234567890')
  })
  it('does not allow challenge field injection', () => {
    expect(() => readChallenge('42\n', address, 1)).toThrow()
    expect(() => readChallenge('42', `${address}\n`, 1)).toThrow()
    expect(() => readChallenge('42', address, NaN)).toThrow()
  })
  it('accepts at most 300 seconds in either direction', () => {
    expect(freshEnough(1_000, 1_000)).toBe(true)
    expect(freshEnough(700, 1_000)).toBe(true)
    expect(freshEnough(1_300, 1_000)).toBe(true)
    expect(freshEnough(699, 1_000)).toBe(false)
    expect(freshEnough(1_301, 1_000)).toBe(false)
  })
  it.each([NaN, Infinity, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects invalid timestamps: %s', (time) => {
    expect(freshEnough(time, 1_000)).toBe(false)
    expect(freshEnough(1_000, time)).toBe(false)
  })
})

describe('message quotas', () => {
  it('limits total stored messages to 200', () => {
    expect(overLimit(Array(199).fill(now - 600_001), now)).toBe(false)
    expect(overLimit(Array(200).fill(now - 600_001), now)).toBe(true)
    expect(overLimit(Array(201).fill(now - 600_001), now)).toBe(true)
  })
  it('limits messages in the last ten minutes to ten, including the boundary', () => {
    expect(overLimit(Array(9).fill(now), now)).toBe(false)
    expect(overLimit(Array(10).fill(now), now)).toBe(true)
    expect(overLimit(Array(10).fill(now - 600_000), now)).toBe(true)
    expect(overLimit(Array(10).fill(now - 600_001), now)).toBe(false)
    expect(overLimit([], now)).toBe(false)
  })
  it('fails closed on invalid upload times and counts future uploads conservatively', () => {
    expect(overLimit([NaN], now)).toBe(true)
    expect(overLimit([], NaN)).toBe(true)
    expect(overLimit(Array(10).fill(now + 1), now)).toBe(true)
  })
})

const mocks = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), put: vi.fn(), readContract: vi.fn(), verifyMessage: vi.fn() }))
vi.mock('@vercel/blob', () => ({ list: mocks.list, get: mocks.get, put: mocks.put }))
vi.mock('@/lib/bsc/config', () => ({ IDENTITY: '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432', client: { readContract: mocks.readContract, verifyMessage: mocks.verifyMessage } }))
import { GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS } from '@/app/api/inbox/[id]/route'

describe('inbox API with mocked chain and private storage', () => {
  const owner = address.toLowerCase()
  const other = '0x2222222222222222222222222222222222222222'
  const context = (id = '42') => ({ params: Promise.resolve({ id }) })
  const post = (body: unknown) => new Request('https://openagent.ing/api/inbox/42', { method: 'POST', body: JSON.stringify(body) })
  const signed = (wallet = owner, ts = Math.floor(now / 1000)) => new Request(`https://openagent.ing/api/inbox/42?${new URLSearchParams({ address: wallet, ts: String(ts), sig: '0x1234' })}`)
  const metadata = (time = at) => ({ pathname: blobPath('42', time, '12345678'), uploadedAt: new Date(time), size: 120, url: 'must-not-leak', downloadUrl: 'must-not-leak', etag: 'etag' })
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token-not-a-secret')
    vi.spyOn(Date, 'now').mockReturnValue(now)
    mocks.readContract.mockResolvedValue(owner)
    mocks.verifyMessage.mockResolvedValue(true)
    mocks.list.mockResolvedValue({ blobs: [], hasMore: false })
    mocks.put.mockResolvedValue({ url: 'must-not-leak' })
  })
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

  it('returns the exact setup error without touching chain or storage', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', '')
    for (const response of [await GET(signed(), context()), await POST(post({ message: 'Hello there!' }), context())]) {
      expect(response.status).toBe(503)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(await response.json()).toEqual({ error: 'The inbox is not set up here.' })
    }
    expect(mocks.readContract).not.toHaveBeenCalled()
    expect(mocks.list).not.toHaveBeenCalled()
  })
  it('writes only cleaned JSON privately and never returns a URL', async () => {
    const response = await POST(post({ message: ' Hello there! ', from: ' Ada ', website: '' }), context('00042'))
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ ok: true })
    expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ prefix: 'inbox/', limit: 1_000 }))
    expect(mocks.put).toHaveBeenCalledWith(expect.stringMatching(/^inbox\/42\/20261209T123456789Z-[a-f0-9]{8}\.json$/), JSON.stringify({ v: 1, at, from: 'Ada', message: 'Hello there!' }), {
      access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json', token: 'test-token-not-a-secret',
    })
  })
  it('rejects malformed JSON, hostile input, and more than 4 KB including multibyte text before chain reads', async () => {
    expect((await POST(new Request('https://openagent.ing', { method: 'POST', body: '{' }), context())).status).toBe(400)
    expect((await POST(post({ message: 'Hello there!', extra: true }), context())).status).toBe(400)
    expect((await POST(post({ message: '界'.repeat(1_500) }), context())).status).toBe(413)
    expect((await POST(post({ message: 'x'.repeat(4_096) }), context())).status).toBe(413)
    expect(mocks.readContract).not.toHaveBeenCalled()
    expect(mocks.put).not.toHaveBeenCalled()
  })
  it('rejects missing agents without storing a message', async () => {
    mocks.readContract.mockResolvedValue('0x0000000000000000000000000000000000000000')
    expect((await POST(post({ message: 'Hello there!' }), context())).status).toBe(404)
    expect(mocks.list).not.toHaveBeenCalled()
    expect(mocks.put).not.toHaveBeenCalled()
  })
  it('enforces the per-inbox quotas and the store-wide cap', async () => {
    mocks.list.mockResolvedValue({ blobs: Array(10).fill(metadata()), hasMore: false })
    expect((await POST(post({ message: 'Hello there!' }), context())).status).toBe(429)
    mocks.list.mockResolvedValue({ blobs: Array(200).fill(metadata('2026-12-08T00:00:00.000Z')), hasMore: false })
    expect((await POST(post({ message: 'Hello there!' }), context())).status).toBe(429)
    // Messages in other inboxes do not count against this one, until the whole store is full.
    mocks.list.mockResolvedValue({ blobs: Array(300).fill({ ...metadata(), pathname: 'inbox/7/20261209T123456789Z-0000abcd.json' }), hasMore: false })
    expect((await POST(post({ message: 'Hello there!' }), context())).status).toBe(200)
    mocks.put.mockClear()
    mocks.list.mockResolvedValue({ blobs: [], hasMore: true, cursor: 'next' })
    expect((await POST(post({ message: 'Hello there!' }), context())).status).toBe(429)
    expect(mocks.put).not.toHaveBeenCalled()
  })
  it('refuses invalid, expired and incorrect signatures before storage access', async () => {
    expect((await GET(new Request('https://openagent.ing/api/inbox/42'), context())).status).toBe(401)
    expect((await GET(signed(owner, Math.floor(now / 1000) - 301), context())).status).toBe(401)
    mocks.verifyMessage.mockResolvedValue(false)
    expect((await GET(signed(), context())).status).toBe(401)
    expect(mocks.readContract).not.toHaveBeenCalled()
    expect(mocks.list).not.toHaveBeenCalled()
  })
  it('checks ownership on every request, allowing the registered agent wallet but not a previous owner', async () => {
    mocks.readContract.mockImplementation(({ functionName }) => Promise.resolve(functionName === 'ownerOf' ? other : owner))
    expect((await GET(signed(), context())).status).toBe(200)
    expect(mocks.verifyMessage).toHaveBeenCalledWith({ address: owner, message: readChallenge('42', owner, Math.floor(now / 1000)), signature: '0x1234' })
    mocks.readContract.mockResolvedValue(other)
    mocks.list.mockClear()
    expect((await GET(signed(), context())).status).toBe(403)
    expect(mocks.list).not.toHaveBeenCalled()
  })
  it('reads only the latest 50 messages privately and returns text fields, newest first', async () => {
    const blobs = Array.from({ length: 51 }, (_, i) => metadata(new Date(now - i * 1000).toISOString())).reverse()
    mocks.list.mockResolvedValue({ blobs, hasMore: false })
    mocks.get.mockImplementation(async (pathname: string) => {
      const blob = blobs.find((item) => item.pathname === pathname)!
      return { statusCode: 200, stream: new Response(JSON.stringify({ v: 1, at: blob.uploadedAt.toISOString(), from: '<b>Ada</b>', message: '<script>alert(1)</script>' })).body }
    })
    const response = await GET(signed(), context())
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const body = await response.json()
    expect(body.messages).toHaveLength(50)
    expect(body.messages[0]).toEqual({ at, from: '<b>Ada</b>', message: '<script>alert(1)</script>' })
    expect(body.messages[49].at).toBe(new Date(now - 49_000).toISOString())
    expect(JSON.stringify(body)).not.toContain('must-not-leak')
    expect(mocks.get).toHaveBeenCalledTimes(50)
    expect(mocks.get).toHaveBeenCalledWith(blobPath('42', at, '12345678'), { access: 'private', token: 'test-token-not-a-secret' })
  })
  it('returns a generic forbidden error for corrupt stored data', async () => {
    mocks.list.mockResolvedValue({ blobs: [metadata()], hasMore: false })
    mocks.get.mockResolvedValue({ statusCode: 200, stream: new Response('{"v":1,"at":"oops","message":"secret content"}').body })
    const response = await GET(signed(), context())
    expect(response.status).toBe(403)
    expect(await response.text()).not.toContain('secret content')
  })
  it('rejects all other supported route methods with no-store', async () => {
    for (const method of [PUT, PATCH, DELETE, HEAD, OPTIONS]) {
      const response = method()
      expect(response.status).toBe(405)
      expect(response.headers.get('cache-control')).toBe('no-store')
    }
  })
})
