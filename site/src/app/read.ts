import { serverDeps, type Deps } from '@/lib/bsc/config'
import { Refusal } from '@/lib/bsc/input'

export const NOT_DEPLOYED = 'Not deployed yet: the UniverseNames contract is not on BNB Chain yet, so no page can be claimed, checked or paid here.'

export type Read<T> = { ok: true; data: T } | { ok: false; status: number; message: string }

/** A server page's read on BNB Chain, with the API's refusals and messages (`respond` in lib/bsc/input) as data. */
export async function read<T>(run: (deps: Deps) => Promise<T>, deps: Deps | null = serverDeps()): Promise<Read<T>> {
  try {
    if (!deps) return { ok: false, status: 503, message: NOT_DEPLOYED }
    return { ok: true, data: await run(deps) }
  } catch (e) {
    if (e instanceof Refusal) return { ok: false, status: e.status, message: e.message }
    console.error(e)
    return { ok: false, status: 502, message: 'BNB Chain is not answering right now, try again shortly' }
  }
}
