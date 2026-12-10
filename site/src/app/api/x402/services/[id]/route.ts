import { serviceDetails } from '@/lib/x402/api'
import { route } from '@/lib/x402/shared'
export const runtime = 'nodejs'
export const GET = (request: Request, context: { params: Promise<{ id: string }> }) => route(async () => serviceDetails(request,(await context.params).id))
