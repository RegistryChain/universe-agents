import { recheck } from '@/lib/find/recheck'
import { authorizeReindex } from '@/lib/x402/api'
import { route } from '@/lib/x402/shared'
export const runtime = 'nodejs'
export const maxDuration = 300
export const GET = (request: Request) => route(async () => { authorizeReindex(request); return recheck() })
export const POST = GET
