import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), put: vi.fn(), del: vi.fn(), verifyMessage: vi.fn(), readContract: vi.fn(), multicall: vi.fn() }))
vi.mock('@vercel/blob', () => ({ list: mocks.list, get: mocks.get, put: mocks.put, del: mocks.del }))
vi.mock('@/lib/bsc/config', async (original) => {
  const actual = await original<typeof import('@/lib/bsc/config')>()
  return { ...actual, client: { verifyMessage: mocks.verifyMessage, readContract: mocks.readContract, multicall: mocks.multicall } }
})
import { MAIL_TOOLS, mailMcpResponse } from './mail'
const address = '0x1111111111111111111111111111111111111111'
const now = Date.parse('2026-12-09T12:34:56.000Z'), ts = now / 1000
const key = '20261209T123456000Z-12345678.json'
const auth = { agentId: '42', address, ts, sig: '0x1234' }
const call = (name: string, args: unknown) => mailMcpResponse(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }), null)
beforeEach(() => {
  vi.resetAllMocks(); vi.spyOn(Date, 'now').mockReturnValue(now); vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test'); vi.stubEnv('MAIL_COMPOSE', 'on')
  mocks.verifyMessage.mockResolvedValue(true); mocks.readContract.mockResolvedValue(address); mocks.list.mockResolvedValue({ blobs: [], hasMore: false })
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs() })
describe('mail MCP integration', () => {
  it('advertises six tools beside existing tools and declares signatures and untrusted content', async () => {
    const response = await mailMcpResponse(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), null)
    const body = await response.json()
    expect(body.result.tools).toHaveLength(10)
    for (const tool of MAIL_TOOLS) {
      expect(tool.description).toContain('untrusted external content'); expect(tool.inputSchema.required).toEqual(expect.arrayContaining(['agentId', 'address', 'ts', 'sig']))
    }
  })
  it('refuses unsigned calls through the real shared checks before storage', async () => {
    const args = { ...auth, sig: '', key, text: 'Hi', to: 'ada@example.com', subject: 'Hello', since: ts - 1 }
    for (const tool of MAIL_TOOLS) {
      const fields = Object.fromEntries(Object.entries(args).filter(([field]) => field in tool.inputSchema.properties))
      const response = await call(tool.name, fields)
      const body = await response.json(); expect(body.result.isError).toBe(true); expect(body.result.content[0].text).toContain('Sign a fresh mailbox request')
    }
    expect(mocks.list).not.toHaveBeenCalled(); expect(mocks.get).not.toHaveBeenCalled(); expect(mocks.put).not.toHaveBeenCalled(); expect(mocks.del).not.toHaveBeenCalled(); expect(mocks.multicall).not.toHaveBeenCalled()
  })
  it('uses shared owner checks and list output without HTTP self-fetching', async () => {
    expect((await (await call('inbox_list', auth)).json()).result.structuredContent).toMatchObject({ messages: [], composeEnabled: true })
    mocks.readContract.mockResolvedValue('0x2222222222222222222222222222222222222222')
    expect((await (await call('inbox_list', auth)).json()).result.isError).toBe(true)
  })
  it('waits for a code and times out through the same implementation', async () => {
    vi.useFakeTimers(); vi.setSystemTime(now); vi.spyOn(Date, 'now').mockRestore()
    const pending = call('inbox_wait_for_otp', { ...auth, since: ts - 1 })
    await vi.advanceTimersByTimeAsync(25_000)
    expect((await (await pending).json()).result.structuredContent).toEqual({ found: false })
    expect(mocks.verifyMessage).toHaveBeenCalledTimes(1)
    mocks.list.mockResolvedValue({ blobs: [{ pathname: `inbox/42/${key}`, size: 800, uploadedAt: new Date(now) }], hasMore: false })
    mocks.get.mockImplementation(async () => ({ statusCode: 200, stream: new Response(JSON.stringify({ v: 2, at: new Date(now).toISOString(), dir: 'in', from: { address: 'ada@example.com', name: 'Ada' }, to: '42@openagent.ing', subject: 'Code', text: 'Code 123456', links: [], otp: { code: '123456', confidence: .99 } })).body }))
    const found = await call('inbox_wait_for_otp', { ...auth, since: ts - 1 })
    expect((await found.json()).result.structuredContent).toMatchObject({ found: true, otp: { code: '123456' } })
  })
})
