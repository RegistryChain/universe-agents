import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('./safeFetch', async (original) => ({ ...await original<typeof import('./safeFetch')>(), safeFetch: vi.fn() }))
import { safeFetch } from './safeFetch'
import { callTool, listTools, readTools } from './mcpClient'
const init = () => Response.json({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-06-18', serverInfo: { name: 'test', version: '1' } } }, { headers: { 'mcp-session-id': 'session123' } })
const setup = (result: Response) => vi.mocked(safeFetch).mockResolvedValueOnce(init()).mockResolvedValueOnce(new Response(null, { status: 202 })).mockResolvedValueOnce(result)
beforeEach(() => vi.resetAllMocks())
describe('minimal MCP client', () => {
  it('initialises and carries session id to notification and JSON tool list', async () => {
    setup(Response.json({ jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'get_price', description: 'Price', inputSchema: { type: 'object' } }] } }))
    expect(await listTools('https://example.com')).toEqual([{ name: 'get_price', description: 'Price', inputSchema: { type: 'object' } }])
    expect(vi.mocked(safeFetch).mock.calls[1][1]?.session).toBe('session123')
    expect(vi.mocked(safeFetch).mock.calls[2][1]?.session).toBe('session123')
    expect(JSON.parse(vi.mocked(safeFetch).mock.calls[0][1]!.body!)).toMatchObject({ method: 'initialize', params: { protocolVersion: '2025-06-18' } })
  })
  it('reads SSE up to matching id then cancels an open stream', async () => {
    const cancel = vi.fn()
    const body = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: {"id":99,"result":{}}\n\ndata: {"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"weather"}]}}\n\n')) }, cancel })
    setup(new Response(body, { headers: { 'content-type': 'text/event-stream' } }))
    expect(await listTools('https://example.com')).toEqual([{ name: 'weather' }]); expect(cancel).toHaveBeenCalled()
  })
  it.each([401, 403])('maps HTTP %s to needs-key', async (status) => {
    vi.mocked(safeFetch).mockResolvedValueOnce(new Response(null, { status }))
    await expect(listTools('https://example.com')).rejects.toMatchObject({ status: 'needs-key' })
  })
  it.each(['header', 'body', 'broken'])('reports 402 payment via %s without paying', async (kind) => {
    const price = { accepts: [{ amount: '100', asset: 'USDC', network: 'eip155:56', payTo: '0x123' }] }
    vi.mocked(safeFetch).mockResolvedValueOnce(new Response(kind === 'body' ? JSON.stringify(price) : 'not json', { status: 402, headers: kind === 'header' ? { 'payment-required': Buffer.from(JSON.stringify(price)).toString('base64') } : {} }))
    await expect(listTools('https://example.com')).rejects.toMatchObject({ status: 'asks-payment', price: kind === 'broken' ? { kind: 'x402' } : { kind: 'x402', amount: '100', asset: 'USDC', network: 'eip155:56' } })
    expect(safeFetch).toHaveBeenCalledTimes(1)
  })
  it('rejects oversized JSON and SSE streams', async () => {
    setup(new Response(' '.repeat(262145), { headers: { 'content-type': 'application/json' } }))
    await expect(listTools('https://example.com')).rejects.toMatchObject({ truncated: true })
    vi.resetAllMocks(); setup(new Response(' '.repeat(262145), { headers: { 'content-type': 'text/event-stream' } }))
    await expect(listTools('https://example.com')).rejects.toMatchObject({ truncated: true })
  })
  it('caps tools, descriptions and schema without dropping a tool', () => {
    const tools = readTools({ tools: Array.from({ length: 70 }, (_, i) => ({ name: `tool${i}`, description: 'x'.repeat(500), inputSchema: { x: 'x'.repeat(4096) } })) })
    expect(tools).toHaveLength(60); expect(tools[0].description).toHaveLength(400); expect(tools[0].inputSchema).toBeUndefined()
  })
  it('returns only MCP result data, including isError', async () => {
    setup(Response.json({ jsonrpc: '2.0', id: 2, result: { content: [{ type: 'text', text: 'untrusted' }], isError: true, structuredContent: { value: 1 }, ignored: 'not returned' } }))
    expect(await callTool('https://example.com', 'price', {})).toEqual({ content: [{ type: 'text', text: 'untrusted' }], isError: true, structuredContent: { value: 1 } })
  })
})
