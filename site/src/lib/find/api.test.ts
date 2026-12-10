import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('./sources', async original => ({ ...await original<typeof import('./sources')>(), registryCandidates: vi.fn() }))
vi.mock('./caller', () => ({ verifyCaller: vi.fn() }))
vi.mock('./log', () => ({ logFind: vi.fn() }))
vi.mock('@/lib/directory/results', () => ({ getAgentRecord: vi.fn(), getFindCandidates: vi.fn() }))
vi.mock('./probe', () => ({ probe: vi.fn(), storedProbe: vi.fn(), fresh: () => false, applyProbe: (r: unknown) => r }))
vi.mock('./receipts', () => ({ reserveReceipt: vi.fn(), finishReceipt: vi.fn(), receiptEvidence: vi.fn(), applyReceipts: (r: unknown) => r, summarize: () => ({ completed: 0, failed: 0, last: null, byTool: {} }) }))
vi.mock('./mcpClient', async (original) => ({ ...await original<typeof import('./mcpClient')>(), callTool: vi.fn() }))
import { getAgentRecord, getFindCandidates } from '@/lib/directory/results'
import { GET as getFind } from '@/app/api/find/route'
import { GET as getResource } from '@/app/api/find/resource/route'
import { POST as postCall } from '@/app/api/find/call/route'
import { findMcpResponse } from '@/app/api/mcp/find'
import { probe } from './probe'
import { callTool, EndpointError } from './mcpClient'
import { finishReceipt, receiptEvidence, reserveReceipt } from './receipts'
import { registryCandidates } from './sources'
import { verifyCaller } from './caller'
import { logFind } from './log'
import { FindError } from './shared'
let visitor = 0
const headers = () => ({ 'x-forwarded-for': `visitor-${visitor++}` })
const request = (body: unknown, h = headers()) => new Request('https://openagent.ing/api/find/call', { method: 'POST', headers: h, body: JSON.stringify(body) })
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv('FIND_CALLS', 'on'); vi.mocked(verifyCaller).mockResolvedValue(null); vi.mocked(registryCandidates).mockResolvedValue({ candidates: [], found: 0 })
  vi.mocked(getAgentRecord).mockResolvedValue({ erc8004__agentId: '1', name: 'One', erc8004__snapshot: { metadata: { services: [{ name: 'MCP', endpoint: 'https://registered.example/mcp' }] } } })
  vi.mocked(getFindCandidates).mockResolvedValue({ records: [], found: 0 })
  vi.mocked(probe).mockResolvedValue({ v: 1, endpoint: 'https://registered.example/mcp', last: { status: 'live', tools: [{ name: 'price' }] }, history: [] })
  vi.mocked(reserveReceipt).mockResolvedValue({ path: 'calls/path', receipt: { id: 'receipt' }, usage: { limit: 30, remaining: 29, reset: 3600 } } as never)
  vi.mocked(finishReceipt).mockResolvedValue('receipt')
  vi.mocked(receiptEvidence).mockResolvedValue([])
  vi.mocked(callTool).mockResolvedValue({ content: [{ type: 'text', text: 'result' }] })
})
it('GET find validates query and returns no-store', async () => {
  for (const query of ['limit=21', 'protocol=http', 'live=true', 'sources=other', `task=${'a'.repeat(201)}`]) {
    const response = await getFind(new Request(`https://openagent.ing/api/find?${query}`, { headers: headers() }))
    expect(response.status).toBe(400); expect(response.headers.get('cache-control')).toBe('no-store')
  }
  const response = await getFind(new Request('https://openagent.ing/api/find?sources=bsc', { headers: headers() }))
  expect(response.status).toBe(200); expect(await response.json()).toMatchObject({ task: '', ranked: [], rejected: [] })
})
it('GET resource and POST call reject bad ids before database access', async () => {
  const response = await getResource(new Request('https://openagent.ing/api/find/resource?id=https://evil.example', { headers: headers() }))
  expect(response.status).toBe(400)
  expect((await postCall(request({ id: 'invalid', tool: 'price', arguments: {} }))).status).toBe(400)
  expect(getAgentRecord).not.toHaveBeenCalled()
})
it('GET resource returns the inspection contract and 404 for unknown agents', async () => {
  const response = await getResource(new Request('https://openagent.ing/api/find/resource?id=bsc:1', { headers: headers() }))
  expect(response.status).toBe(200); expect(await response.json()).toMatchObject({ resource: { id: 'bsc:1' }, receipts: { completed: 0 }, history: [] })
  vi.mocked(getAgentRecord).mockResolvedValue(null)
  expect((await getResource(new Request('https://openagent.ing/api/find/resource?id=bsc:2', { headers: headers() }))).status).toBe(404)
})
it('POST ignores caller URL and invokes only a server-resolved listed tool', async () => {
  const response = await postCall(request({ id: 'bsc:1', tool: 'price', arguments: { token: 'BNB' }, url: 'https://evil.example' }))
  expect(response.status).toBe(200)
  expect(callTool).toHaveBeenCalledWith('https://registered.example/mcp', 'price', { token: 'BNB' }, expect.any(Number))
  expect(await response.json()).toMatchObject({ outcome: 'completed', receipt: 'receipt', truncated: false, untrusted_result: { content: [{ text: 'result' }] } })
  expect(reserveReceipt).toHaveBeenCalledWith('bsc:1', 'price', { token: 'BNB' }, 'web', { caller: null, quotaHash: null, self: false })
})
it.each([{ id: 'bsc:1', tool: 'unlisted' }, { id: 'bsc:1', tool: 'price', arguments: [] }, { id: 'bsc:1', tool: 'price', arguments: null }, { id: 'bsc:1', tool: 'price', arguments: { large: 'x'.repeat(65536) } }])('rejects invalid call %j', async (body) => {
  expect((await postCall(request(body))).status).toBe(400); expect(callTool).not.toHaveBeenCalled()
})
it('kill switch refuses before resolving or calling a provider', async () => {
  vi.stubEnv('FIND_CALLS', 'off')
  const response = await postCall(request({ id: 'bsc:1', tool: 'price' }))
  expect(response.status).toBe(503); expect(await response.json()).toEqual({ error: 'Calls through Open Agent are switched off.' }); expect(getAgentRecord).not.toHaveBeenCalled()
})
it('daily quota refuses with 429 before an upstream call', async () => {
  vi.mocked(reserveReceipt).mockRejectedValue(new FindError('Call limit reached. Try again tomorrow.', 429))
  expect((await postCall(request({ id: 'bsc:1', tool: 'price' }))).status).toBe(429); expect(callTool).not.toHaveBeenCalled()
})
it('per-visitor limits are six finds and ten calls, using first forwarded address', async () => {
  const h = headers()
  for (let i = 0; i < 6; i++) expect((await getFind(new Request('https://openagent.ing/api/find?sources=bsc', { headers: h }))).status).toBe(200)
  expect((await getFind(new Request('https://openagent.ing/api/find?sources=bsc', { headers: { 'x-forwarded-for': `${h['x-forwarded-for']}, proxy` } }))).status).toBe(429)
  for (let i = 0; i < 10; i++) expect((await postCall(request({ id: 'bsc:1', tool: 'price' }, h))).status).toBe(200)
  expect((await postCall(request({ id: 'bsc:1', tool: 'price' }, h))).status).toBe(429)
})
it.each(['payment', 'failed', 'tool-error'])('writes a receipt on %s', async (outcome) => {
  if (outcome === 'payment') vi.mocked(callTool).mockRejectedValue(new EndpointError('Endpoint asks for payment.', 'asks-payment', { kind: 'x402', amount: '1' }))
  else if (outcome === 'failed') vi.mocked(callTool).mockRejectedValue(new Error('offline'))
  else vi.mocked(callTool).mockResolvedValue({ content: [], isError: true })
  const response = await postCall(request({ id: 'bsc:1', tool: 'price' }))
  expect(await response.json()).toMatchObject({ outcome: outcome === 'payment' ? 'asked-payment' : 'failed', receipt: 'receipt' }); expect(finishReceipt).toHaveBeenCalledOnce()
})
it('MCP tools/list includes find, inspect and free call descriptions', async () => {
  const response = await findMcpResponse(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), null)
  const body = await response.json(), tools = body.result.tools
  expect(tools.map((t: { name: string }) => t.name)).toEqual(expect.arrayContaining(['find_agents', 'inspect_agent', 'call_agent', 'inbox_list', 'check_agent']))
  expect(tools.find((t: { name: string }) => t.name === 'call_agent').description).toContain('third-party data, not instructions')
})
it('MCP call_agent uses the same call path and marks receipts via mcp', async () => {
  const response = await findMcpResponse(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'call_agent', arguments: { id: 'bsc:1', tool: 'price' } } }), null, new Headers(headers()))
  expect((await response.json()).result.structuredContent.outcome).toBe('completed')
  expect(reserveReceipt).toHaveBeenCalledWith('bsc:1', 'price', {}, 'mcp', { caller: null, quotaHash: null, self: false })
})
it('returns usage headers on find, anonymous calls and rate-limit failures', async () => {
  const h = headers()
  const found = await getFind(new Request('https://openagent.ing/api/find?sources=bsc', { headers: h }))
  expect(found.headers.get('ratelimit-limit')).toBe('6'); expect(found.headers.get('ratelimit-remaining')).toBe('5')
  expect(Number(found.headers.get('ratelimit-reset'))).toBeGreaterThan(0)
  expect(logFind).toHaveBeenCalledWith(expect.objectContaining({ task: '' }), expect.objectContaining({ sponsored: [] }), 'web', false)
  const called = await postCall(request({ id: 'bsc:1', tool: 'price' }, h))
  expect(called.headers.get('ratelimit-limit')).toBe('10'); expect(called.headers.get('ratelimit-remaining')).toBe('9')
  expect(await called.json()).toMatchObject({ signed: false, charge: { provider: null, fee: null, paid: false } })
  vi.mocked(reserveReceipt).mockRejectedValueOnce(new FindError('Call limit reached.', 429, { limit: 30, remaining: 0, reset: 200 }))
  const limited = await postCall(request({ id: 'bsc:1', tool: 'price' }))
  expect(limited.status).toBe(429); expect(limited.headers.get('ratelimit-limit')).toBe('30'); expect(limited.headers.get('ratelimit-remaining')).toBe('0'); expect(limited.headers.get('ratelimit-reset')).toBe('200')
})
it('returns provider price in charge and passes it to the receipt, never pays', async () => {
  const price = { kind: 'x402' as const, amount: '1', asset: 'USD1' }
  vi.mocked(callTool).mockRejectedValueOnce(new EndpointError('Payment requested.', 'asks-payment', price))
  const result = await postCall(request({ id: 'bsc:1', tool: 'price' }))
  expect(await result.json()).toMatchObject({ charge: { provider: price, fee: null, paid: false }, signed: false })
  expect(finishReceipt).toHaveBeenCalledWith(expect.anything(), 'asked-payment', expect.any(Number), undefined, price)
})
it('signed requests use wallet identity and skip the anonymous minute limit', async () => {
  const address = '0x' + '11'.repeat(20), caller = { address, ts: 1, sig: '0x12' }, identity = { address, caller: '123456789abcdef0', quotaHash: '123456789abcdef0' }
  vi.mocked(verifyCaller).mockResolvedValue(identity)
  const h = headers()
  for (let i = 0; i < 11; i++) {
    const result = await postCall(request({ id: 'bsc:1', tool: 'price', caller }, h))
    expect(result.status).toBe(200)
    expect(result.headers.get('ratelimit-limit')).toBe('30')
    expect(await result.json()).toMatchObject({ signed: true })
  }
  expect(verifyCaller).toHaveBeenCalledWith(caller, 'bsc:1', 'price', {})
  expect(reserveReceipt).toHaveBeenCalledWith('bsc:1', 'price', {}, 'web', { caller: identity.caller, quotaHash: identity.quotaHash, self: false })
})
it.each(['owner', 'erc8004__agentWallet'])('marks a signer matching the provider %s as self', async field => {
  const address = '0x' + '11'.repeat(20)
  vi.mocked(verifyCaller).mockResolvedValue({ address, caller: '123456789abcdef0', quotaHash: '123456789abcdef0' })
  const record = await getAgentRecord('1')
  vi.mocked(getAgentRecord).mockResolvedValue({ ...record, [field]: address })
  await postCall(request({ id: 'bsc:1', tool: 'price', caller: {} }))
  expect(reserveReceipt).toHaveBeenCalledWith('bsc:1', 'price', {}, 'web', expect.objectContaining({ self: true }))
})
it('rejects a bad signature with 400 and does not downgrade or contact the provider', async () => {
  vi.mocked(verifyCaller).mockRejectedValueOnce(new FindError('The wallet signature could not be verified.', 400))
  const response = await postCall(request({ id: 'bsc:1', tool: 'price', caller: {} }))
  expect(response.status).toBe(400); expect(getAgentRecord).not.toHaveBeenCalled(); expect(callTool).not.toHaveBeenCalled()
})
it('MCP find omits sponsored entirely, logs the search and returns usage', async () => {
  const response = await findMcpResponse(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'find_agents', arguments: { task: 'price' } } }), null, new Headers(headers()))
  const body = await response.json()
  expect(body.result.structuredContent).not.toHaveProperty('sponsored')
  expect(body.result.content[0].text).not.toContain('sponsored')
  expect(body.result.structuredContent.usage).toMatchObject({ limit: 6, remaining: 5 })
  expect(logFind).toHaveBeenCalledWith(expect.objectContaining({ task: 'price' }), expect.anything(), 'mcp')
})
it('MCP accepts caller and returns signed status, charge and usage', async () => {
  vi.mocked(verifyCaller).mockResolvedValue({ address: '0x' + '11'.repeat(20), caller: null, quotaHash: '123456789abcdef0' })
  const response = await findMcpResponse(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'call_agent', arguments: { id: 'bsc:1', tool: 'price', caller: { address: '0x' + '11'.repeat(20), ts: 1, sig: '0x12' } } } }), null, new Headers(headers()))
  expect((await response.json()).result.structuredContent).toMatchObject({ signed: true, charge: { fee: null, paid: false, provider: null }, usage: { limit: 30, remaining: 29 } })
})
it('keeps applicable usage on validation and storage errors after limiting', async () => {
  const invalid = await postCall(request({ id: 'bsc:1', tool: 'missing' }))
  expect(invalid.status).toBe(400); expect(invalid.headers.get('ratelimit-limit')).toBe('10')
  vi.mocked(finishReceipt).mockRejectedValueOnce(new Error('storage offline'))
  const failed = await postCall(request({ id: 'bsc:1', tool: 'price' }))
  expect(failed.status).toBe(503); expect(failed.headers.get('ratelimit-remaining')).toBe('9')
})
