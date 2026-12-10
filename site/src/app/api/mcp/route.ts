import { serverDeps } from '@/lib/bsc/config'
import { boundedText, mailResponse } from '@/lib/inboxStore'
import { findMcpResponse } from './find'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

/** POST /api/mcp: the MCP server (Streamable HTTP, stateless, JSON answers): check_agent, get_profile, build_transaction, get_stats (docs/bsc/MCP.md). */
export async function POST(req: Request) {
  let raw: string | null
  try { raw = await boundedText(req.body, 65_536) } catch { raw = null }
  if (raw === null) return mailResponse({ error: 'Keep the MCP request under 64 KB.' }, 413)
  return findMcpResponse(raw, serverDeps(), req.headers)
}

/** No SSE stream: the server never sends anything unasked. */
export function GET() {
  return Response.json(
    { message: 'This is an MCP endpoint: POST JSON-RPC 2.0 messages to it (Streamable HTTP, JSON answers, no SSE stream). Setup: https://openagent.ing/llms.txt' },
    { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } },
  )
}
