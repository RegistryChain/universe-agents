import { serverDeps, type Deps } from '@/lib/bsc/config'
import { Refusal, refuseAi } from '@/lib/bsc/input'

export const NOT_DEPLOYED = 'Not deployed yet: the UniverseNames contract is not on BNB Chain yet, so nothing can be claimed, checked or paid here.'

export type Read<T> = { ok: true; data: T } | { ok: false; status: number; message: string }

/**
 * A server page's read on BNB Chain, with the API's refusals and messages (`respond` in lib/bsc/input) as data.
 * `inputs` ending in `.ai` are refused first, even before the contract is deployed.
 */
export async function read<T>(run: (deps: Deps) => Promise<T>, inputs: unknown[] = [], deps: Deps | null = serverDeps()): Promise<Read<T>> {
  try {
    refuseAi(inputs)
    if (!deps) return { ok: false, status: 503, message: NOT_DEPLOYED }
    return { ok: true, data: await run(deps) }
  } catch (e) {
    if (e instanceof Refusal) return { ok: false, status: e.status, message: e.message }
    console.error(e)
    return { ok: false, status: 502, message: 'BNB Chain is not answering right now, try again shortly' }
  }
}
