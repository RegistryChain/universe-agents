import { authorizeReindex } from '@/lib/x402/api'
import { reindex } from '@/lib/x402/indexer'
import { route } from '@/lib/x402/shared'
export const runtime = 'nodejs'
export const maxDuration = 300
export const GET = (request: Request) => route(async () => { authorizeReindex(request); return reindex() })
export const POST = GET
