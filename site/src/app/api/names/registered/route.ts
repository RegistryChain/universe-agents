import type { NextRequest } from 'next/server'

import { client } from '@/lib/bsc/config'
import { respond } from '@/lib/bsc/input'
import { registered } from '@/lib/bsc/registered'

/** GET /api/names/registered?tx=<hash>: `{ agentId, owner }` of the ERC-8004 agent that transaction registered on BNB Chain (docs/bsc/SPEC.md). */
export async function GET(req: NextRequest) {
  return respond(() => registered(req.nextUrl.searchParams, client))
}
