import { respond } from '@/lib/bsc/input'
import { permit } from '@/lib/bsc/permit'

/** POST /api/names/permit `{ label, holder }`: a signed claim permit (docs/bsc/SPEC.md). */
export async function POST(req: Request) {
  const body = ((await req.json().catch(() => null)) ?? {}) as { label?: unknown; holder?: unknown }
  return respond((deps) => permit(body, deps), [body.label, body.holder])
}
