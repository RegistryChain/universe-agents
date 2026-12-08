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
