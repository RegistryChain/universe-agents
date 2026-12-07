import { respond } from '@/lib/bsc/input'
import { profile } from '@/lib/bsc/profile'

/** GET /api/names/profile/<label>: a name's public profile (docs/bsc/SPEC.md). */
export async function GET(_req: Request, { params }: { params: Promise<{ label: string }> }) {
  const { label } = await params
  return respond((deps) => profile(label, deps), [label])
}
