import { respond } from '@/lib/bsc/input'
import { permit } from '@/lib/bsc/permit'

/** POST /api/names/permit `{ label, holder }`: a signed claim permit (docs/bsc/SPEC.md). */
export async function POST(req: Request) {
  return respond(async (deps) => permit(((await req.json().catch(() => null)) ?? {}) as { label?: unknown; holder?: unknown }, deps))
}
