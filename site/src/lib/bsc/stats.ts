import { universeNamesAbi } from './abi'
import type { Deps } from './config'
import { holders, recent, scanLogs } from './logs'

/** Exports stats (GET /api/names/stats logic): `{ contract, names, checkIns, payments, holders, recent: [{ type, wallet, handle, txHash, blockNumber }] }`. Server only. */
export async function stats(deps: Deps) {
  const counter = (functionName: 'names' | 'checkIns' | 'payments') =>
    deps.client.readContract({ address: deps.contract, abi: universeNamesAbi, functionName }).then(Number)
  const [names, checkIns, payments, logs] = await Promise.all([counter('names'), counter('checkIns'), counter('payments'), scanLogs(deps)])
  return { contract: deps.contract, names, checkIns, payments, holders: holders(logs), recent: recent(logs) }
}
