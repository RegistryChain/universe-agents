import { serverDeps } from '@/lib/bsc/config'
import { mcpResponse } from '@/lib/bsc/mcp'

/** POST /api/mcp: the MCP server (Streamable HTTP, stateless, JSON answers): check_agent, get_profile, build_transaction, get_stats (docs/bsc/MCP.md). */
export async function POST(req: Request) {
  return mcpResponse(await req.text(), serverDeps())
}

/** No SSE stream: the server never sends anything unasked. */
export function GET() {
  return Response.json(
    { message: 'This is an MCP endpoint: POST JSON-RPC 2.0 messages to it (Streamable HTTP, JSON answers, no SSE stream). Setup: https://universe-names.vercel.app/llms.txt' },
    { status: 405, headers: { Allow: 'POST' } },
  )
}
