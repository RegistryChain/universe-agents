import { encodeAbiParameters, encodeEventTopics, type Hex } from 'viem'
import { describe, expect, it, vi } from 'vitest'
import { allowanceModuleAbi, LIMIT_TOKENS, SAFE_BSC } from './safe'
import { decodeSpend, readSafeActivity } from './safeActivity'
const safe = '0x1111111111111111111111111111111111111111', delegate = '0x2222222222222222222222222222222222222222', to = '0x3333333333333333333333333333333333333333'
const top = 13_000_000n
const log = (blockNumber = top - 1n) => ({ address: SAFE_BSC.allowanceModule, blockNumber, transactionHash: `0x${'a'.repeat(64)}` as Hex, logIndex: 1, removed: false, data: encodeAbiParameters([{ type: 'address' }, { type: 'address' }, { type: 'address' }, { type: 'uint96' }, { type: 'uint16' }], [delegate, LIMIT_TOKENS.USDT, to, 30n * 10n ** 18n, 2]), topics: encodeEventTopics({ abi: allowanceModuleAbi, eventName: 'ExecuteAllowanceTransfer', args: { safe } }) as Hex[] })
function fake() {
  const getBlock = vi.fn(async ({ blockNumber = top }: { blockNumber?: bigint } = {}) => ({ number: blockNumber, timestamp: blockNumber * 3n }))
  const getLogs = vi.fn(async (_args: unknown) => [] as ReturnType<typeof log>[])
  return { getBlock, getLogs, client: { getBlock, getLogs } as unknown as Parameters<typeof readSafeActivity>[2] }
}
describe('treasury activity', () => {
  it('decodes events and rejects wrong Safe, malformed, pending and removed logs', () => {
    expect(decodeSpend(log(), safe, 123)).toMatchObject({ delegate, recipient: to, token: LIMIT_TOKENS.USDT, amount: 30n * 10n ** 18n, timestamp: 123 })
    expect(decodeSpend(log(), to, 123)).toBeNull()
    expect(decodeSpend({ ...log(), data: '0x' }, safe, 123)).toBeNull()
    expect(decodeSpend({ ...log(), blockNumber: null }, safe, 123)).toBeNull()
    expect(decodeSpend({ ...log(), removed: true }, safe, 123)).toBeNull()
  })
  it('reads exactly 10,000 blocks in backwards 5,000-block ranges indexed by Safe', async () => {
    const f = fake(); f.getLogs.mockResolvedValueOnce([log(top - 3n), { ...log(top - 1n), logIndex: 2 }])
    const result = await readSafeActivity(safe, {}, f.client)
    expect(f.getLogs.mock.calls).toEqual([[expect.objectContaining({ address: SAFE_BSC.allowanceModule, args: { safe }, fromBlock: top - 4999n, toBlock: top })], [expect.objectContaining({ fromBlock: top - 9999n, toBlock: top - 5000n })]])
    expect(result.spends.map((row) => row.blockNumber)).toEqual([top - 1n, top - 3n])
    expect(result.fromTime).toBe(Number((top - 9999n) * 3n))
    expect(result.stopped).toBe(false)
  })
  it('halves refused ranges without gaps and throws on minimum-range failures', async () => {
    const f = fake(); f.getLogs.mockRejectedValueOnce(new Error('range'))
    await readSafeActivity(safe, {}, f.client)
    expect(f.getLogs.mock.calls).toHaveLength(5)
    expect(f.getLogs).toHaveBeenNthCalledWith(2, expect.objectContaining({ fromBlock: top - 2499n, toBlock: top }))
    const broken = fake(); broken.getLogs.mockRejectedValue(new Error('offline'))
    await expect(readSafeActivity(safe, {}, broken.client)).rejects.toThrow('offline')
    expect(broken.getLogs).toHaveBeenCalledTimes(4)
  })
  it('stops after the completed page, with progress and no further requests', async () => {
    const f = fake(), controller = new AbortController(), progress = vi.fn(() => controller.abort())
    const result = await readSafeActivity(safe, { day: true, signal: controller.signal, onProgress: progress }, f.client)
    expect(result.stopped).toBe(true); expect(progress).toHaveBeenCalledOnce(); expect(f.getLogs).toHaveBeenCalledOnce()
    expect(result.fromBlock).toBe(top - 4999n)
    const cancelled = fake(); await readSafeActivity(safe, { signal: controller.signal }, cancelled.client)
    expect(cancelled.getLogs).not.toHaveBeenCalled()
  })
  it('measures 24 hours by timestamps', async () => {
    const f = fake(); f.getLogs.mockResolvedValueOnce([log()])
    const result = await readSafeActivity(safe, { day: true }, f.client)
    expect(f.getLogs).toHaveBeenCalledTimes(6)
    expect(result.toTime - result.fromTime).toBe(86400)
    expect(result.spends).toHaveLength(1)
  })
})
