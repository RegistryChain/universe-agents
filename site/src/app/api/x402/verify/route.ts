import { verifyListed } from '@/lib/x402/api'
import { route } from '@/lib/x402/shared'
export const runtime = 'nodejs'
export const POST = (request: Request) => route(() => verifyListed(request))
