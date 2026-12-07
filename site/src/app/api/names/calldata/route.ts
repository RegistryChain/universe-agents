import type { NextRequest } from 'next/server'

import { calldata } from '@/lib/bsc/calldata'
import { respond } from '@/lib/bsc/input'

/** GET /api/names/calldata?action=…: `{ to, value, data, chainId, summary }` for `baw contract-call preview` (docs/bsc/SPEC.md). */
export async function GET(req: NextRequest) {
  return respond((deps) => calldata(req.nextUrl.searchParams, deps), req.nextUrl.searchParams.values())
}
