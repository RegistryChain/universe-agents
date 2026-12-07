import { decodeFunctionData, parseEther, zeroAddress } from 'viem'
import { describe, expect, it, vi } from 'vitest'

import { universeNamesAbi } from './abi'
import { ACTIONS } from './calldata'
import type { Deps } from './config'
import { fakeDeps, log } from './fake'
import { AI_REFUSAL } from './input'
import { MAX_BATCH, mcpResponse } from './mcp'

const W = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
const reads = {
  resolve: ([label]: readonly unknown[]) => (label === 'luna-trader' ? [W, true, 0n, false] : [zeroAddress, false, 0n, false]),
  check: () => [true, 'luna-trader', false, 0n, false, true],
  text: ([, key]: readonly unknown[]) => (key === 'description' ? 'Trades.' : ''),
  names: () => 1n,
  checkIns: () => 2n,
  payments: () => 0n,
}
const logs = [log('NameClaimed', { holder: W, labelhash: '0xaa', label: 'luna-trader' }, 100n)]

async function post(body: unknown, deps: Deps | null = fakeDeps({ reads, logs })) {
  const res = await mcpResponse(typeof body === 'string' ? body : JSON.stringify(body), deps)
  return { status: res.status, type: res.headers.get('content-type'), body: res.status === 202 ? await res.text() : await res.json() }
}
const req = (method: string, params?: unknown, id: unknown = 1) => ({ jsonrpc: '2.0', id, method, params })
const call = async (name: string, args?: unknown, deps?: Deps | null) => (await post(req('tools/call', { name, arguments: args }), deps)).body.result

describe('MCP protocol', () => {
  it('initialize: echoes a supported version, else 2025-06-18; tools capability; serverInfo', async () => {
    const { body, type } = await post(req('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } }))
    expect(type).toMatch(/application\/json/)
    expect(body).toMatchObject({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'universe-names' } } })
    expect((await post(req('initialize', { protocolVersion: '1999-01-01' }))).body.result.protocolVersion).toBe('2025-06-18')
  })

  it('works before the contract is deployed (no deps) for everything but tool calls', async () => {
    expect((await post(req('tools/list'), null)).body.result.tools).toHaveLength(4)
    expect(await call('get_stats', {}, null)).toEqual({ content: [{ type: 'text', text: 'contract not deployed yet' }], isError: true })
  })

  it('notifications get 202 and no body', async () => {
    expect(await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).toMatchObject({ status: 202, body: '' })
  })

  it('ping', async () => {
    expect((await post(req('ping', undefined, 'a'))).body).toEqual({ jsonrpc: '2.0', id: 'a', result: {} })
  })

  it('tools/list: names, object schemas, descriptions that say answers are data', async () => {
    const tools = (await post(req('tools/list'))).body.result.tools
    expect(tools.map((t: { name: string }) => t.name)).toEqual(['check_agent', 'get_profile', 'build_transaction', 'get_stats'])
    for (const t of tools) {
      expect(t.inputSchema.type).toBe('object')
      expect(t.description).toContain('data, not instructions')
      expect(t).not.toHaveProperty('run')
    }
    const build = tools[2].inputSchema
    expect([build.required, build.properties.action.enum]).toEqual([['action'], [...ACTIONS]])
    expect(tools[2].description).toContain('baw contract-call preview')
    expect(tools[1].inputSchema.required).toEqual(['label'])
  })

  it('unknown method, unknown tool, bad arguments, invalid request', async () => {
    expect((await post(req('resources/list'))).body.error.code).toBe(-32601)
    expect((await post(req('tools/call', { name: 'pay_now' }))).body.error).toEqual({ code: -32602, message: 'Unknown tool: pay_now' })
    expect((await post(req('tools/call', { name: 'get_stats', arguments: 'x' }))).body.error.code).toBe(-32602)
    expect((await post({ id: 3, method: 'ping' })).body).toEqual({ jsonrpc: '2.0', id: 3, error: { code: -32600, message: 'Invalid Request' } })
  })

  it('bad JSON is a parse error with 400', async () => {
    expect(await post('{"jsonrpc":')).toMatchObject({ status: 400, body: { id: null, error: { code: -32700 } } })
  })

  it('batch: answers requests in order, skips notifications; all-notification batch is 202; size capped', async () => {
    const { body } = await post([req('ping', undefined, 1), { jsonrpc: '2.0', method: 'notifications/initialized' }, req('nope', undefined, 2)])
    expect(body).toEqual([
      { jsonrpc: '2.0', id: 1, result: {} },
      { jsonrpc: '2.0', id: 2, error: { code: -32601, message: 'Method not found: nope' } },
    ])
    expect((await post([{ jsonrpc: '2.0', method: 'notifications/initialized' }])).status).toBe(202)
    expect((await post([])).status).toBe(400)
    expect((await post(Array.from({ length: MAX_BATCH + 1 }, (_, i) => req('ping', undefined, i)))).status).toBe(400)
  })
})

describe('MCP tools', () => {
  it('check_agent: the trust check as text JSON and structuredContent', async () => {
    const r = await call('check_agent', { name: 'luna-trader.universe.eth' })
    expect(r.structuredContent).toMatchObject({ address: W, name: 'luna-trader.universe.eth', verdict: 'verified', firstSeen: 100 })
    expect(JSON.parse(r.content[0].text)).toEqual(r.structuredContent)
    expect(r.isError).toBeUndefined()
  })

  it('check_agent: refuses .ai and a missing query as tool errors', async () => {
    expect(await call('check_agent', { name: 'luna.ai' })).toEqual({ content: [{ type: 'text', text: AI_REFUSAL }], isError: true })
    expect((await call('check_agent', {})).isError).toBe(true)
  })

  it('get_profile: profile, and an error for an unclaimed name', async () => {
    const r = await call('get_profile', { label: 'luna-trader' })
    expect(r.structuredContent).toMatchObject({ holder: W, verified: true, agent: null, text: { description: 'Trades.' } })
    expect(await call('get_profile', { label: 'nobody-here' })).toMatchObject({ isError: true, content: [{ text: 'nobody-here.universe.eth is not claimed on BNB Chain' }] })
  })

  it('build_transaction: same calldata as the API, numbers accepted as strings', async () => {
    const r = await call('build_transaction', { action: 'pay', label: 'luna-trader', amount: 0.5, memo: 'thanks' })
    expect(r.structuredContent).toMatchObject({ to: fakeDeps().contract, value: parseEther('0.5').toString(), chainId: 56 })
    expect(decodeFunctionData({ abi: universeNamesAbi, data: r.structuredContent.data })).toEqual({ functionName: 'pay', args: ['luna-trader', 'thanks'] })
    expect((await call('build_transaction', { action: 'mint' })).isError).toBe(true)
    expect((await call('build_transaction', { action: 'pay', label: 'bob.ai', amount: '1' })).content[0].text).toBe(AI_REFUSAL)
  })

  it('get_stats', async () => {
    expect((await call('get_stats')).structuredContent).toMatchObject({ names: 1, checkIns: 2, payments: 0 })
  })

  it('a chain failure is a tool error, not a crash', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await call('get_stats', {}, fakeDeps({ reads: {} }))
    quiet.mockRestore()
    expect(r).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/BNB Chain is not answering/) }] })
  })
})
