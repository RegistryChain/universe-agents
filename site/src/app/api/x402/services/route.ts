import { listServices } from '@/lib/x402/api'
import { route } from '@/lib/x402/shared'
export const runtime = 'nodejs'
export const GET = (request: Request) => route(() => listServices(request))
