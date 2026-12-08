import { respond } from '@/lib/bsc/input'
import { profile } from '@/lib/bsc/profile'

/** GET /api/names/profile/<name.ai or 0x wallet>: the page of an Agent ID name; an unclaimed one gives its name only. */
export async function GET(_req: Request, { params }: { params: Promise<{ label: string }> }) {
  const { label } = await params
  return respond((deps) => profile(label, deps))
}
