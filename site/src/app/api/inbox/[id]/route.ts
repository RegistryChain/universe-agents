import { get, list, type ListBlobResultBlob } from '@vercel/blob'
import { isAddress, zeroAddress } from 'viem'
import { identityAbi } from '@/lib/bsc/abi'
import { client, IDENTITY } from '@/lib/bsc/config'
import { agentIdOk, freshEnough, parseMessage, readChallenge, type StoredInboxMessage } from '@/lib/inbox'
import { boundedText, storeMessage } from '@/lib/inboxStore'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }
const NOT_SET_UP = 'The inbox is not set up here.'
const BODY_LIMIT = 4_096

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
}

async function allMessages(id: string, token: string): Promise<ListBlobResultBlob[]> {
  const blobs: ListBlobResultBlob[] = []
  let cursor: string | undefined
  do {
    const page = await list({ prefix: `inbox/${id}/`, limit: 200, cursor, token })
    blobs.push(...page.blobs)
    if (!page.hasMore) break
    if (!page.cursor || page.cursor === cursor) throw new Error('The inbox could not be read.')
    cursor = page.cursor
  } while (true)
  return blobs
}

export async function POST(request: Request, context: Context) {
  const token = process.env.BLOB_READ_WRITE_TOKEN
  if (!token) return reply({ error: NOT_SET_UP }, 503)
  const { id: rawId } = await context.params
  if (!agentIdOk(rawId)) return reply({ error: 'Use a valid agent number.' }, 400)
  const id = BigInt(rawId).toString()
  let parsed: ReturnType<typeof parseMessage>
  try {
    const text = await boundedText(request.body, BODY_LIMIT)
    if (text === null || Buffer.byteLength(text, 'utf8') > BODY_LIMIT) return reply({ error: 'Keep the whole message form to 4 KB or less.' }, 413)
    parsed = parseMessage(JSON.parse(text))
  } catch {
    return reply({ error: 'Send the message as valid JSON.' }, 400)
  }
  if ('error' in parsed) return reply(parsed, 400)
  const stored = await storeMessage(id, parsed, token)
  return 'error' in stored ? reply({ error: stored.error }, stored.status) : reply({ ok: true })
}

export async function GET(request: Request, context: Context) {
  const token = process.env.BLOB_READ_WRITE_TOKEN
  if (!token) return reply({ error: NOT_SET_UP }, 503)
  try {
    const { id: rawId } = await context.params
    const query = new URL(request.url).searchParams
    const address = query.get('address') ?? ''
    const time = query.get('ts') ?? ''
    const sig = query.get('sig') ?? ''
    if (!agentIdOk(rawId) || !isAddress(address) || address.toLowerCase() === zeroAddress || !agentIdOk(time) || !freshEnough(Number(time), Math.floor(Date.now() / 1000))) {
      return reply({ error: 'Sign a fresh inbox request with your wallet.' }, 401)
    }
    if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(sig) || /\s/.test(sig) || sig.length > 32_770 || ['address', 'ts', 'sig'].some((key) => query.getAll(key).length !== 1)) {
      return reply({ error: 'Sign a fresh inbox request with your wallet.' }, 401)
    }
    const verified = await client.verifyMessage({ address, message: readChallenge(rawId, address, Number(time)), signature: sig as `0x${string}` })
    if (!verified) return reply({ error: 'The wallet signature could not be verified.' }, 401)
    const id = BigInt(rawId).toString()
    const [owner, agentWallet] = await Promise.all([
      client.readContract({ address: IDENTITY, abi: identityAbi, functionName: 'ownerOf', args: [BigInt(id)], blockTag: 'latest' }),
      client.readContract({ address: IDENTITY, abi: identityAbi, functionName: 'getAgentWallet', args: [BigInt(id)], blockTag: 'latest' }),
    ])
    if (owner === zeroAddress || ![owner.toLowerCase(), agentWallet.toLowerCase()].includes(address.toLowerCase())) {
      return reply({ error: 'Use the wallet that owns this agent or its registered agent wallet.' }, 403)
    }
    const blobs = (await allMessages(id, token)).sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime()).slice(0, 50)
    const messages: StoredInboxMessage[] = []
    // Read a bounded number sequentially to avoid a burst of 50 storage requests.
    for (const blob of blobs) {
      if (!new RegExp(`^inbox/${id}/[0-9TZ]+-[0-9a-f]{8}\\.json$`).test(blob.pathname) || blob.size > 8_192) throw new Error('Unreadable inbox')
      const result = await get(blob.pathname, { access: 'private', token })
      if (!result || result.statusCode !== 200) throw new Error('Unreadable inbox')
      const text = await boundedText(result.stream, 8_192)
      if (text === null) throw new Error('Unreadable inbox')
      const value: unknown = JSON.parse(text)
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Unreadable inbox')
      const stored = value as Record<string, unknown>
      if (Object.keys(stored).some((key) => !['v', 'at', 'from', 'message'].includes(key)) || stored.v !== 1 || typeof stored.at !== 'string' || !Number.isFinite(Date.parse(stored.at)) || new Date(stored.at).toISOString() !== stored.at) throw new Error('Unreadable inbox')
      const clean = parseMessage({ from: stored.from, message: stored.message })
      if ('error' in clean) throw new Error('Unreadable inbox')
      messages.push({ at: stored.at, ...clean })
    }
    return reply({ messages: messages.sort((a, b) => b.at.localeCompare(a.at)) })
  } catch {
    return reply({ error: 'The inbox could not be read. Sign again and try later.' }, 403)
  }
}

function methodNotAllowed() {
  return Response.json({ error: 'Use GET to read or POST to send a message.' }, {
    status: 405, headers: { 'Cache-Control': 'no-store', Allow: 'GET, POST' },
  })
}

export const PUT = methodNotAllowed
export const PATCH = methodNotAllowed
export const DELETE = methodNotAllowed
export const HEAD = methodNotAllowed
export const OPTIONS = methodNotAllowed
