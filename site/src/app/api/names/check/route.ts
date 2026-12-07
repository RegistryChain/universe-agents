import type { NextRequest } from 'next/server'

import { check } from '@/lib/bsc/check'
import { respond } from '@/lib/bsc/input'

/** GET /api/names/check?name=<label> or ?address=0x…: the trust check (docs/bsc/SPEC.md). */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  return respond((deps) => check({ name: q.get('name'), address: q.get('address') }, deps), q.values())
}
