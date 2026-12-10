import { abortable, boundedText, RESPONSE_LIMIT, safeFetch } from './safeFetch'
import { object, text } from './shared'
import type { CallAnswer, Price, Tool } from './types'

export class EndpointError extends Error {
  constructor(message: string, readonly status: 'down' | 'needs-key' | 'asks-payment' = 'down', readonly price?: Price, readonly truncated = false) { super(message) }
}
export function paymentPrice(header: string | null, body: string): Price {
  for (const raw of [header && header.length < 32_768 ? Buffer.from(header, 'base64').toString('utf8') : '', body]) {
    try {
      const parsed = object(JSON.parse(raw || '{}')), first = object(Array.isArray(parsed.accepts) ? parsed.accepts[0] : null)
      const amount = text(first.maxAmountRequired ?? first.amount, 100), asset = text(first.asset, 200), network = text(first.network, 100)
      if (amount) return { kind: 'x402', amount, ...(asset ? { asset } : {}), ...(network ? { network } : {}) }
    } catch { /* An unreadable payment request remains a payment request. */ }
  }
  return { kind: 'x402' }
}
export async function checkStatus(response: Response, signal: AbortSignal) {
  if (response.status === 401 || response.status === 403) { await response.body?.cancel(); throw new EndpointError('Endpoint needs a key.', 'needs-key') }
  if (response.status === 402) {
    let body = ''
    try { body = await abortable(boundedText(response.body, RESPONSE_LIMIT), signal) ?? '' } catch { /* The header can still carry a price. */ }
    throw new EndpointError('Endpoint asks for payment.', 'asks-payment', paymentPrice(response.headers.get('payment-required'), body))
  }
  if (!response.ok) { await response.body?.cancel(); throw new EndpointError(`Endpoint returned HTTP ${response.status}.`) }
}
async function rpcMessage(response: Response, id: number, signal: AbortSignal): Promise<Record<string, unknown>> {
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    const raw = await abortable(boundedText(response.body, RESPONSE_LIMIT), signal)
    if (raw === null) throw new EndpointError('Endpoint response exceeded 256 KB.', 'down', undefined, true)
    const message = object(JSON.parse(raw))
    if (message.jsonrpc !== '2.0' || message.id !== id) throw new EndpointError('Endpoint returned an unexpected message.')
    return message
  }
  const reader = response.body?.getReader()
  if (!reader) throw new EndpointError('Endpoint returned no message.')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0, buffer = '', data: string[] = []
  function event(): Record<string, unknown> | null {
    if (!data.length) return null
    const raw = data.join('\n'); data = []
    try { const message = object(JSON.parse(raw)); return message.jsonrpc === '2.0' && message.id === id ? message : null } catch { return null }
  }
  try {
    for (;;) {
      const { value, done } = await abortable(reader.read(), signal)
      if (done) { const message = event(); if (message) return message; throw new EndpointError('Endpoint returned no matching message.') }
      size += value.byteLength
      if (size > RESPONSE_LIMIT) throw new EndpointError('Endpoint response exceeded 256 KB.', 'down', undefined, true)
      buffer += decoder.decode(value, { stream: true })
      let newline: number
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, ''); buffer = buffer.slice(newline + 1)
        if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
        if (!line) { const message = event(); if (message) return message }
      }
    }
  } finally { void reader.cancel().catch(() => {}); reader.releaseLock() }
}
export function readTools(value: unknown): Tool[] {
  const tools = object(value).tools
  if (!Array.isArray(tools)) throw new EndpointError('Endpoint returned no tool list.')
  const seen = new Set<string>()
  return tools.slice(0, 60).flatMap((entry): Tool[] => {
    const tool = object(entry), name = text(tool.name, 128)
    if (!name || name !== tool.name || seen.has(name)) return []
    seen.add(name)
    const description = text(tool.description, 400)
    const schema = tool.inputSchema
    return [{ name, ...(description ? { description } : {}), ...(schema && typeof schema === 'object' && Buffer.byteLength(JSON.stringify(schema)) <= 4096 ? { inputSchema: schema } : {}) }]
  })
}
async function request(endpoint: string, method: 'tools/list' | 'tools/call', params: unknown, timeout: number) {
  const signal = AbortSignal.timeout(timeout)
  let session: string | undefined
  async function rpc(method: string, params: unknown, id?: number) {
    const response = await safeFetch(endpoint, { body: JSON.stringify({ jsonrpc: '2.0', ...(id === undefined ? {} : { id }), method, params }), session, signal })
    await checkStatus(response, signal)
    const returnedSession = response.headers.get('mcp-session-id')
    if (returnedSession && /^[\x21-\x7e]{1,512}$/.test(returnedSession)) session = returnedSession
    const message = await rpcMessage(response, id!, signal)
    if (message.error || !message.result || typeof message.result !== 'object' || Array.isArray(message.result)) throw new EndpointError('Endpoint reported an MCP error.')
    return object(message.result)
  }
  const initialized = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'openagent', version: '0.1' } }, 1)
  if (!initialized.protocolVersion || !initialized.serverInfo) throw new EndpointError('Endpoint did not initialize MCP.')
  try {
    const response = await safeFetch(endpoint, { body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), session, signal: AbortSignal.any([signal, AbortSignal.timeout(1000)]) })
    await response.body?.cancel()
  } catch { /* Notifications have no reply and do not determine liveness. */ }
  return rpc(method, params, 2)
}
export const listTools = async (endpoint: string): Promise<Tool[]> => readTools(await request(endpoint, 'tools/list', {}, 8000))
export async function callTool(endpoint: string, tool: string, args: Record<string, unknown>, timeout = 25_000): Promise<NonNullable<CallAnswer['untrusted_result']>> {
  const result = await request(endpoint, 'tools/call', { name: tool, arguments: args }, Math.min(timeout, 25_000))
  if (result.isError !== undefined && typeof result.isError !== 'boolean') throw new EndpointError('Endpoint returned an invalid error flag.')
  if (!Array.isArray(result.content) && !('structuredContent' in result)) throw new EndpointError('Endpoint returned no tool result.')
  if (result.content !== undefined && (!Array.isArray(result.content) || result.content.some((c) => typeof object(c).type !== 'string'))) throw new EndpointError('Endpoint returned invalid content.')
  return { ...(Array.isArray(result.content) ? { content: result.content } : {}), ...(typeof result.isError === 'boolean' ? { isError: result.isError } : {}), ...('structuredContent' in result ? { structuredContent: result.structuredContent } : {}) }
}
