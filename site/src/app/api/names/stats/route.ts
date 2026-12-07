import { respond } from '@/lib/bsc/input'
import { stats } from '@/lib/bsc/stats'

export const dynamic = 'force-dynamic'

/** GET /api/names/stats: contract counters and recent activity (docs/bsc/SPEC.md). */
export async function GET() {
  return respond(stats)
}
