import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keccak256, toBytes } from 'viem'
import { blobPath, deleteChallenge, emailToMessage, MAX_HTML, messageKeyOk, readChallenge, sendChallenge } from './inbox'
const mocks = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), put: vi.fn(), del: vi.fn(), readContract: vi.fn(), multicall: vi.fn(), verifyMessage: vi.fn(), fetch: vi.fn() }))
vi.mock('@vercel/blob', () => ({ list: mocks.list, get: mocks.get, put: mocks.put, del: mocks.del }))
vi.mock('@/lib/bsc/config', () => ({ CONTRACT: '0x3333333333333333333333333333333333333333', BABT: '0x4444444444444444444444444444444444444444', IDENTITY: '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432', client: { readContract: mocks.readContract, verifyMessage: mocks.verifyMessage, multicall: mocks.multicall } }))
import { DELETE, GET } from '@/app/api/inbox/[id]/route'
import { POST as SEND } from '@/app/api/inbox/[id]/send/route'
import { waitForOtp } from './inboxStore'
const address = '0x1111111111111111111111111111111111111111', other = '0x2222222222222222222222222222222222222222'
const at = '2026-12-09T12:34:56.000Z', now = Date.parse(at), ts = now / 1000
const key = '20261209T123456000Z-12345678.json'
const auth = { address, ts, sig: '0x1234' }
const context = (id = '42') => ({ params: Promise.resolve({ id }) })
const request = (body: unknown) => new Request('https://openagent.ing/api/inbox/42', { method: 'POST', body: JSON.stringify(body) })
const signed = (extra: Record<string, string> = {}) => new Request(`https://openagent.ing/api/inbox/42?${new URLSearchParams({ ...auth, ts: String(ts), ...extra })}`)
const compose = (extra = {}) => request({ ...auth, to: 'ada@example.com', subject: 'Hello', text: 'A message', ...extra })
const message = (extra = {}) => ({ ...emailToMessage({ from: 'ada@example.com', to: '42@openagent.ing', subject: 'Hello', text: 'A message', html: '<p>Hello</p>', dmarc: 'pass' }), v: 2, at, ...extra })
const blob = (id = '42', dir: 'in' | 'out' | 'new' = 'in', time = at) => ({ pathname: blobPath(id, time, '12345678', dir), uploadedAt: new Date(time), size: 800 })
beforeEach(() => {
  vi.resetAllMocks(); vi.spyOn(Date, 'now').mockReturnValue(now)
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token'); vi.stubEnv('RESEND_API_KEY', 'test-key'); vi.stubEnv('MAIL_COMPOSE', 'on'); vi.stubGlobal('fetch', mocks.fetch)
  mocks.verifyMessage.mockResolvedValue(true); mocks.readContract.mockResolvedValue(address)
  mocks.multicall.mockImplementation(async ({ contracts }) => contracts.map(() => ({ status: 'success', result: 1n })))
  mocks.list.mockResolvedValue({ blobs: [blob()], hasMore: false })
  mocks.get.mockImplementation(async () => ({ statusCode: 200, stream: new Response(JSON.stringify(message())).body }))
  mocks.put.mockResolvedValue({}); mocks.del.mockResolvedValue(undefined); mocks.fetch.mockImplementation(async () => Response.json({ id: 'sent' }))
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('HTML and read-one', () => {
  it('keeps bounded HTML and never returns it in lists', async () => {
    expect(emailToMessage({ html: 'h'.repeat(MAX_HTML) }).html).toHaveLength(MAX_HTML)
    expect(emailToMessage({ html: 'h'.repeat(MAX_HTML + 1) }).html).toBeUndefined()
    const list = await (await GET(signed(), context())).json()
    expect(list.messages[0]).toMatchObject({ hasHtml: true, text: 'A message' }); expect(list.messages[0]).not.toHaveProperty('html')
    const read = await (await GET(signed({ key }), context())).json()
    expect(read.message).toMatchObject({ hasHtml: true, html: '<p>Hello</p>' })
    expect(JSON.stringify(read)).not.toMatch(/msgId|test-token/)
  })
  it('refuses unsigned and malformed read-one requests before storage', async () => {
    expect((await GET(signed({ sig: '' , key }), context())).status).toBe(401)
    expect((await GET(signed({ key: '../7/' + key }), context())).status).toBe(400)
    expect(mocks.get).not.toHaveBeenCalled()
  })
})
describe('delete', () => {
  it('binds the key and deletes only this agent’s exact inbound or sent path', async () => {
    for (const suffix of ['', '.out', '.new.out']) {
      const target = key.replace('.json', `${suffix}.json`)
      mocks.get.mockImplementationOnce(async () => ({ statusCode: 200, stream: new Response(JSON.stringify(message({ dir: suffix ? 'out' : 'in' }))).body }))
      expect((await DELETE(request({ ...auth, key: target }), context())).status).toBe(200)
      expect(mocks.verifyMessage).toHaveBeenLastCalledWith({ address, message: deleteChallenge('42', address, ts, target), signature: auth.sig })
      expect(mocks.del).toHaveBeenLastCalledWith(`inbox/42/${target}`, { token: 'test-token' })
    }
  })
  it('retains a content-free sent receipt before deletion and fails closed if it cannot be saved', async () => {
    const target = key.replace('.json', '.new.out.json')
    mocks.get.mockImplementation(async () => ({ statusCode: 200, stream: new Response(JSON.stringify(message({ dir: 'out' }))).body }))
    expect((await DELETE(request({ ...auth, key: target }), context())).status).toBe(200)
    expect(mocks.put).toHaveBeenCalledWith(`inbox/42/deleted/${target}`, '{}', expect.objectContaining({ allowOverwrite: false }))
    mocks.put.mockRejectedValueOnce(Error('store unavailable')); mocks.del.mockClear()
    expect((await DELETE(request({ ...auth, key: target }), context())).status).toBe(503)
    expect(mocks.del).not.toHaveBeenCalled()
  })
  it('refuses invalid auth, a wrong key, and another agent’s key', async () => {
    expect((await DELETE(request({ ...auth, sig: '', key }), context())).status).toBe(401)
    expect((await DELETE(request({ ...auth, key: '../7/' + key }), context())).status).toBe(400)
    mocks.get.mockImplementation(async (path: string) => path.startsWith('inbox/7/') ? { statusCode: 200, stream: new Response(JSON.stringify(message())).body } : null)
    expect((await DELETE(request({ ...auth, key }), context())).status).toBe(404)
    mocks.readContract.mockResolvedValue(other)
    expect((await DELETE(request({ ...auth, key }), context())).status).toBe(403)
    expect(mocks.del).not.toHaveBeenCalled()
  })
})
describe('composing', () => {
  it('binds exact recipient, subject and body and saves the sent copy', async () => {
    const challenge = sendChallenge('42', address, ts, 'ADA@example.com', 'مرحبا', 'Text ')
    expect(challenge).toBe(`Open Agent mail\nAgent #42\nWallet ${address}\nTime ${ts}\nSend to ada@example.com\nSubject ${keccak256(toBytes('مرحبا'))}\nBody ${keccak256(toBytes('Text '))}`)
    for (const args of [['bob@example.com', 'مرحبا', 'Text '], ['ADA@example.com', 'مرحبا ', 'Text '], ['ADA@example.com', 'مرحبا', 'Text']]) expect(sendChallenge('42', address, ts, ...args as [string, string, string])).not.toBe(challenge)
    expect((await SEND(compose(), context())).status).toBe(200)
    expect(mocks.verifyMessage).toHaveBeenCalledWith({ address, message: sendChallenge('42', address, ts, 'ada@example.com', 'Hello', 'A message'), signature: auth.sig })
    const [path, json] = mocks.put.mock.calls[0]
    expect(path).toMatch(/\.new\.out\.json$/); expect(messageKeyOk(path.split('/').at(-1))).toBe(true)
    expect(JSON.parse(json)).toMatchObject({ dir: 'out', to: 'ada@example.com', subject: 'Hello', text: expect.stringContaining('Sent by agent #42') })
    const outgoing = JSON.parse(mocks.fetch.mock.calls[0][1].body)
    expect(outgoing).toMatchObject({ from: 'Agent #42 <42@openagent.ing>', to: ['ada@example.com'] })
  })
  it('accepts KYC on either wallet, rejects a denial and fails closed on partial or thrown chain errors', async () => {
    mocks.readContract.mockImplementation(({ functionName }) => Promise.resolve(functionName === 'ownerOf' ? address : other))
    for (const results of [[1n, 0n], [0n, 1n]]) {
      mocks.multicall.mockResolvedValueOnce(results.map((result) => ({ status: 'success', result })))
      expect((await SEND(compose(), context())).status).toBe(200)
    }
    mocks.multicall.mockResolvedValueOnce([{ status: 'success', result: 0n }, { status: 'success', result: 0n }])
    const denied = await SEND(compose(), context()); expect(denied.status).toBe(403); expect(await denied.text()).toContain('Sending a new email needs a Binance KYC token on the wallet that owns the agent or on its registered agent wallet.')
    mocks.multicall.mockResolvedValueOnce([{ status: 'success', result: 1n }, { status: 'failure', error: Error('secret') }])
    expect((await SEND(compose(), context())).status).toBe(503)
    mocks.multicall.mockRejectedValueOnce(Error('secret')); expect((await SEND(compose(), context())).status).toBe(503)
    expect(mocks.fetch).toHaveBeenCalledTimes(2)
  })
  it('refuses malformed content and auth before reading KYC or storage', async () => {
    for (const fields of [{ to: ['ada@example.com'] }, { to: '42@OPENAGENT.ING' }, { to: 'a@example.com,b@example.com' }, { subject: '' }, { subject: 's'.repeat(201) }, { text: ' ' }, { text: 'x'.repeat(5001) }, { extra: 1 }]) expect((await SEND(compose(fields), context())).status).toBe(400)
    expect((await SEND(compose({ sig: '' }), context())).status).toBe(401)
    expect(mocks.multicall).not.toHaveBeenCalled(); expect(mocks.list).not.toHaveBeenCalled(); expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it('enforces separate agent and site caps and allows old messages', async () => {
    for (const blobs of [Array(3).fill(blob('42', 'new')), Array(20).fill(blob('7', 'new'))]) {
      mocks.list.mockResolvedValueOnce({ blobs: blobs.map((b, i) => ({ ...b, pathname: b.pathname.replace('-12345678.', `-${i.toString(16).padStart(8, '0')}.`) })), hasMore: false }); expect((await SEND(compose(), context())).status).toBe(429)
    }
    expect(mocks.fetch).not.toHaveBeenCalled()
    mocks.list.mockResolvedValueOnce({ blobs: [...Array(50).fill(blob('42', 'out')), ...Array(20).fill(blob('42', 'new', new Date(now - 86_400_001).toISOString()))], hasMore: false })
    expect((await SEND(compose(), context())).status).toBe(200)
  })
  it('counts deleted sent receipts toward caps and does not send a deleted retry again', async () => {
    mocks.list.mockResolvedValueOnce({ blobs: Array(3).fill(0).map((_, i) => ({ ...blob('42', 'new'), pathname: `inbox/42/deleted/20261209T12345${i}000Z-12345678.new.out.json` })), hasMore: false })
    expect((await SEND(compose(), context())).status).toBe(429)
    expect(mocks.fetch).not.toHaveBeenCalled()
    expect((await SEND(compose(), context())).status).toBe(200)
    const path = mocks.put.mock.calls[0][0]
    mocks.list.mockResolvedValueOnce({ blobs: [{ ...blob('42', 'new'), pathname: path.replace('/42/', '/42/deleted/') }], hasMore: false })
    expect(await (await SEND(compose(), context())).json()).toEqual({ ok: true })
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
  })
  it('turns compose off without touching services and reports it in list', async () => {
    vi.stubEnv('MAIL_COMPOSE', 'off')
    expect((await SEND(compose(), context())).status).toBe(503)
    expect(mocks.verifyMessage).not.toHaveBeenCalled(); expect(mocks.fetch).not.toHaveBeenCalled()
    expect((await (await GET(signed(), context())).json()).composeEnabled).toBe(false)
  })
  it('saves nothing on Resend failure, hides diagnostics and deduplicates identical retries', async () => {
    mocks.fetch.mockResolvedValueOnce(new Response('secret', { status: 500 }))
    let response = await SEND(compose(), context()); expect(response.status).toBe(502); expect(await response.text()).not.toContain('secret'); expect(mocks.put).not.toHaveBeenCalled()
    response = await SEND(compose(), context()); expect(response.status).toBe(200)
    const path = mocks.put.mock.calls[0][0]
    mocks.list.mockResolvedValueOnce({ blobs: [{ ...blob('42', 'new'), pathname: path }], hasMore: false })
    expect(await (await SEND(compose(), context())).json()).toEqual({ ok: true })
    expect(mocks.fetch).toHaveBeenCalledTimes(2)
  })
})
describe('OTP wait', () => {
  it('returns a newer inbound code using one read signature', async () => {
    mocks.get.mockImplementationOnce(async () => ({ statusCode: 200, stream: new Response(JSON.stringify(message({ otp: { code: '123456', confidence: .95 } }))).body }))
    expect(await waitForOtp('42', auth, ts - 1)).toMatchObject({ found: true, key, otp: { code: '123456' } })
    expect(mocks.verifyMessage).toHaveBeenCalledWith({ address, message: readChallenge('42', address, ts), signature: auth.sig })
  })
  it('polls with one signature and times out within 25 seconds, ignoring old and sent mail', async () => {
    vi.useFakeTimers(); vi.setSystemTime(now); vi.spyOn(Date, 'now').mockRestore()
    mocks.get.mockImplementation(async () => ({ statusCode: 200, stream: new Response(JSON.stringify(message({ otp: { code: '123456', confidence: .95 } }))).body }))
    mocks.list.mockResolvedValue({ blobs: [blob(), blob('42', 'out')], hasMore: false })
    const result = waitForOtp('42', auth, ts)
    await vi.advanceTimersByTimeAsync(25_000)
    expect(await result).toEqual({ found: false }); expect(mocks.list).toHaveBeenCalledTimes(9); expect(mocks.verifyMessage).toHaveBeenCalledTimes(1)
  })
})
