import { callTool, EndpointError } from './mcpClient'
import { probe } from './probe'
import { finishReceipt, reserveReceipt } from './receipts'
import { FindError } from './shared'
import { resolveResource } from './sources'
import type { CallAnswer } from './types'
export async function call(raw: Record<string, unknown>, via: 'web' | 'mcp'): Promise<CallAnswer> {
  if (process.env.FIND_CALLS === 'off') throw new FindError('Calls through Open Agent are switched off.', 503)
  const deadline = Date.now() + 27_000
  const args = raw.arguments === undefined ? {} : raw.arguments
  if (!args || typeof args !== 'object' || Array.isArray(args) || ![Object.prototype, null].includes(Object.getPrototypeOf(args))) throw new FindError('Tool arguments must be a plain object.', 400)
  if (Buffer.byteLength(JSON.stringify(raw)) > 65_536) throw new FindError('Keep the request under 64 KB.', 400)
  if (typeof raw.tool !== 'string' || !raw.tool.length || raw.tool.length > 128) throw new FindError('Choose a tool from the latest probe.', 400)
  const { resource } = await resolveResource(raw.id)
  if (!resource.endpoints.mcp) throw new FindError('This resource has no MCP endpoint.', 400)
  const p = await probe(resource)
  if (!p.last.tools?.some((t) => t.name === raw.tool)) throw new FindError('Choose a tool from the latest probe.', 400)
  const reserved = await reserveReceipt(resource.id, raw.tool, args as Record<string, unknown>, via), started = Date.now()
  let result: CallAnswer['untrusted_result'], outcome: CallAnswer['outcome'] = 'failed', error: string | undefined, price: CallAnswer['price'], truncated = false
  try {
    result = await callTool(resource.endpoints.mcp, raw.tool, args as Record<string, unknown>, Math.max(1, deadline - Date.now() - 2000))
    outcome = result.isError ? 'failed' : 'completed'
    if (result.isError) error = 'The tool reported a failure.'
  } catch (cause) {
    if (cause instanceof EndpointError) { outcome = cause.status === 'asks-payment' ? 'asked-payment' : 'failed'; price = cause.price; truncated = cause.truncated; error = cause.message }
    else error = 'The endpoint did not return a valid result.'
  }
  const ms = Date.now() - started, receipt = await finishReceipt(reserved, outcome, ms, result)
  return { outcome, ms, receipt, truncated, ...(result ? { untrusted_result: result } : {}), ...(price ? { price } : {}), ...(error ? { error } : {}) }
}
