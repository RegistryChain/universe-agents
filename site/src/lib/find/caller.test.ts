import { beforeEach, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'
import { verifyMessage } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
vi.mock('@/lib/bsc/config', () => ({ client: { verifyMessage: vi.fn() } }))
import { client } from '@/lib/bsc/config'
import { verifyCaller } from './caller'
import { callChallenge } from './challenge'
const account = privateKeyToAccount(`0x${'12'.repeat(32)}`), other = privateKeyToAccount(`0x${'34'.repeat(32)}`)
beforeEach(() => {
  vi.stubEnv('RECEIPT_HASH_KEY', 'test-key'); vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'blob-test-key')
  vi.mocked(client.verifyMessage).mockImplementation(args => verifyMessage(args))
})
async function signed() {
  const ts = Math.floor(Date.now() / 1000), address = account.address
  return { address, ts, sig: await account.signMessage({ message: callChallenge('bsc:1', 'price', address, ts, { token: 'BNB' }) }) }
}
it('verifies the exact challenge and hashes the lowercased wallet', async () => {
  const auth = await signed(), result = await verifyCaller(auth, 'bsc:1', 'price', { token: 'BNB' })
  expect(callChallenge('bsc:1', 'price', auth.address, auth.ts, {})).toMatch(new RegExp(`^Open Agent call\\nResource bsc:1\\nTool price\\nWallet ${auth.address.toLowerCase()}\\nTime ${auth.ts}\\nArguments 0x[a-f0-9]{64}$`))
  expect(result?.caller).toBe(createHmac('sha256', 'test-key').update(auth.address.toLowerCase()).digest('hex').slice(0, 16))
  expect(client.verifyMessage).toHaveBeenCalledWith(expect.objectContaining({ address: auth.address, signature: auth.sig }))
})
it('rejects stale, future, wrong text, wrong signer and malformed signatures', async () => {
  const auth = await signed()
  for (const patch of [{ ts: auth.ts - 301 }, { ts: auth.ts + 301 }, { address: other.address }, { sig: 'invalid' }]) await expect(verifyCaller({ ...auth, ...patch }, 'bsc:1', 'price', { token: 'BNB' })).rejects.toMatchObject({ status: 400 })
  for (const [id, tool, args] of [['bsc:2', 'price', { token: 'BNB' }], ['bsc:1', 'other', { token: 'BNB' }], ['bsc:1', 'price', { token: 'ETH' }]] as const) await expect(verifyCaller(auth, id, tool, args)).rejects.toMatchObject({ status: 400 })
  await expect(verifyCaller(null, 'bsc:1', 'price', {})).rejects.toMatchObject({ status: 400 })
})
it('keeps wallet quota identity but no proof without the receipt key', async () => {
  vi.stubEnv('RECEIPT_HASH_KEY', '')
  const result = await verifyCaller(await signed(), 'bsc:1', 'price', { token: 'BNB' })
  expect(result).toMatchObject({ caller: null, quotaHash: expect.stringMatching(/^[a-f0-9]{16}$/) })
  expect(await verifyCaller(undefined, 'bsc:1', 'price', {})).toBeNull()
})
it('uses the public client for smart-wallet verification and fails closed on RPC errors', async () => {
  vi.mocked(client.verifyMessage).mockResolvedValueOnce(true)
  expect(await verifyCaller(await signed(), 'bsc:1', 'price', { token: 'BNB' })).not.toBeNull()
  vi.mocked(client.verifyMessage).mockRejectedValueOnce(new Error('RPC offline'))
  await expect(verifyCaller(await signed(), 'bsc:1', 'price', { token: 'BNB' })).rejects.toMatchObject({ status: 400 })
})
