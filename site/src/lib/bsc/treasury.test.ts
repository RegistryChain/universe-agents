import { erc20Abi, parseUnits, zeroAddress, type Address } from 'viem'
import { bsc } from 'viem/chains'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { USDC, USDT, type Reader } from './config'
import { formatTreasuryBalance, readTreasury, treasuryWallet } from './treasury'

const OWNER: Address = '0x1111111111111111111111111111111111111111'
const AGENT: Address = '0x2222222222222222222222222222222222222222'
const fake = (multicall = vi.fn().mockResolvedValue([0n, 0n, 0n])) => ({ client: { multicall } as Pick<Reader, 'multicall'>, multicall })

afterEach(() => vi.useRealTimers())

describe('treasuryWallet', () => {
  it('prefers the agent wallet and otherwise uses the owner, excluding unset wallets', () => {
    expect(treasuryWallet(AGENT, OWNER)).toBe(AGENT)
    expect(treasuryWallet('', OWNER)).toBe(OWNER)
    expect(treasuryWallet(zeroAddress, OWNER)).toBe(OWNER)
    expect(treasuryWallet('invalid', zeroAddress)).toBeNull()
  })
})

describe('formatTreasuryBalance', () => {
  it('rounds BNB and supported tokens without losing bigint precision', () => {
    expect(formatTreasuryBalance(parseUnits('1.23456', 18), 'BNB')).toBe('1.2346')
    expect(formatTreasuryBalance(parseUnits('1234.567', 18), 'USDT')).toBe('1,234.57')
    expect(formatTreasuryBalance(parseUnits('999.999', 18), 'USDC')).toBe('1,000')
    expect(formatTreasuryBalance(parseUnits('9007199254740993.125', 18), 'USDC')).toBe('9,007,199,254,740,993.13')
  })

  it('distinguishes zero from dust and rejects negative values', () => {
    expect(formatTreasuryBalance(0n, 'BNB')).toBe('0')
    expect(formatTreasuryBalance(1n, 'BNB')).toBe('< 0.0001')
    expect(formatTreasuryBalance(1n, 'USDT')).toBe('< 0.01')
    expect(() => formatTreasuryBalance(-1n, 'USDC')).toThrow(RangeError)
  })
})

describe('readTreasury', () => {
  it('reads all three supported assets in one multicall and shapes exact and displayed balances', async () => {
    const { client, multicall } = fake(vi.fn().mockResolvedValue([parseUnits('0.12345', 18), parseUnits('12.5', 18), 0n]))
    expect(await readTreasury(AGENT, client)).toEqual({ status: 'ok', wallet: AGENT, balances: [
      { symbol: 'BNB', amount: '0.1235', exact: '0.12345' },
      { symbol: 'USDT', amount: '12.5', exact: '12.5' },
      { symbol: 'USDC', amount: '0', exact: '0' },
    ] })
    expect(multicall).toHaveBeenCalledOnce()
    expect(multicall).toHaveBeenCalledWith({
      allowFailure: false, batchSize: 0,
      contracts: [
        expect.objectContaining({ address: bsc.contracts.multicall3.address, functionName: 'getEthBalance', args: [AGENT] }),
        { address: USDT, abi: erc20Abi, functionName: 'balanceOf', args: [AGENT] },
        { address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [AGENT] },
      ],
    })
  })

  it('deduplicates concurrent reads, refreshes after a minute and isolates wallets', async () => {
    vi.useFakeTimers()
    const { client, multicall } = fake()
    await Promise.all([readTreasury(AGENT, client), readTreasury(AGENT, client)])
    await vi.advanceTimersByTimeAsync(59_999)
    await readTreasury(AGENT, client)
    expect(multicall).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await readTreasury(AGENT, client)
    await readTreasury(OWNER, client)
    expect(multicall).toHaveBeenCalledTimes(3)
  })

  it('bounds a stalled read and shows unavailable rather than invented balances', async () => {
    vi.useFakeTimers()
    const { client } = fake(vi.fn().mockImplementation(() => new Promise(() => {})))
    const result = readTreasury(AGENT, client)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(await result).toEqual({ status: 'unavailable', wallet: AGENT })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('handles an RPC rejection and never exposes the error details', async () => {
    const { client } = fake(vi.fn().mockRejectedValue(new Error('private RPC details')))
    expect(await readTreasury(AGENT, client)).toEqual({ status: 'unavailable', wallet: AGENT })
  })

  it.each([[0n], [0n, -1n, 0n], [0n, undefined, 0n], [0n, '0', 0n]])('rejects incomplete or malformed responses: %s', async (...values) => {
    const { client } = fake(vi.fn().mockResolvedValue(values))
    expect(await readTreasury(AGENT, client)).toEqual({ status: 'unavailable', wallet: AGENT })
  })

  it('does not query an invalid or missing wallet', async () => {
    const { client, multicall } = fake()
    expect(await readTreasury('', client)).toEqual({ status: 'no-wallet' })
    expect(await readTreasury(zeroAddress, client)).toEqual({ status: 'no-wallet' })
    expect(multicall).not.toHaveBeenCalled()
  })
})
