import { type Address, getAbiItem } from 'viem'

import { identityAbi } from '@/lib/bsc/abi'
import { client, IDENTITY } from '@/lib/bsc/config'

const MAX_FILE = 100_000

/** The JSON object inside a `data:application/json` URI (base64 or plain), or null. */
export function dataUriJson(uri: string): null | Record<string, unknown> {
  const match = /^data:application\/json(;[^,]*)?,/i.exec(uri)
  if (!match || uri.length > MAX_FILE) {
    return null
  }
  const body = uri.slice(match[0].length)
  try {
    const json = /;base64/i.test(match[1] ?? '') ? new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0))) : decodeURIComponent(body)
    const file: unknown = JSON.parse(json)
    return file && typeof file === 'object' && !Array.isArray(file) ? (file as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/**
 * An agent the index has not read yet, straight from the ERC-8004 registry, in the shape of an index record:
 * owner, agent wallet and, when the registration file is on chain as a data: URI, its contents.
 * A file behind a link is not fetched here: the address is anyone's to set.
 */
export async function getAgentOnChain(agentId: string): Promise<null | Record<string, unknown>> {
  if (!/^\d{1,15}$/.test(agentId)) {
    return null
  }
  const call = { abi: identityAbi, address: IDENTITY, args: [BigInt(agentId)] as const }
  const [owner, uri, wallet] = await client.multicall({
    contracts: [
      { ...call, functionName: 'ownerOf' },
      { ...call, functionName: 'tokenURI' },
      { ...call, functionName: 'getAgentWallet' },
    ],
  })
  if (owner.status !== 'success') {
    return null
  }
  const tokenURI = uri.status === 'success' ? uri.result : ''
  const file = dataUriJson(tokenURI) ?? {}
  return {
    description: file.description,
    erc8004__agentId: agentId,
    erc8004__agentWallet: wallet.status === 'success' ? wallet.result : '',
    erc8004__snapshot: { metadata: file },
    erc8004__tokenURI: tokenURI.startsWith('data:') ? '' : tokenURI,
    image: file.image,
    name: file.name,
    owner: owner.result,
  }
}

/** publicnode caps a log read at 10k blocks; two reads are about four hours of BNB Chain. */
const RANGE = 10_000n
const RANGES = 2n

/** Agent ids from a wallet's transfers that the index does not hold: each once, newest first, at most 20. */
export function freshIds(tokenIds: readonly bigint[], known: ReadonlySet<string>): string[] {
  return [...new Set(tokenIds.map(String))]
    .filter((id) => !known.has(id))
    .sort((a, b) => Number(b) - Number(a))
    .slice(0, 20)
}

/**
 * Agents a wallet received in the last hours and still owns, for the hour or so before the index reads them.
 * shortcut: the registry cannot list a wallet's agents, so only the last RANGE * RANGES blocks of its log are read;
 * read a longer log (an RPC without the cap) if the index ever lags for more than a few hours.
 */
export async function recentOwnedOnChain(owner: Address, known: ReadonlySet<string>): Promise<Record<string, unknown>[]> {
  const head = await client.getBlockNumber()
  const logs = await Promise.all(
    Array.from({ length: Number(RANGES) }, (_, i) =>
      client.getLogs({
        address: IDENTITY,
        args: { to: owner },
        event: getAbiItem({ abi: identityAbi, name: 'Transfer' }),
        fromBlock: head - RANGE * BigInt(i + 1) + 1n,
        toBlock: head - RANGE * BigInt(i),
      }),
    ),
  )
  const ids = freshIds(logs.flat().flatMap((log) => (log.args.tokenId === undefined ? [] : [log.args.tokenId])), known)
  const records = await Promise.all(ids.map((id) => getAgentOnChain(id)))
  // A transfer in is not ownership now.
  return records.filter((r): r is Record<string, unknown> => !!r && String(r.owner).toLowerCase() === owner.toLowerCase())
}
