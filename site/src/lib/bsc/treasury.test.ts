import { erc20Abi, parseUnits, zeroAddress, type Address } from 'viem'
import { bsc } from 'viem/chains'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { USDC, USDT, type Reader } from './config'
import { APEX } from './apex'
import { formatTreasuryBalance, readTreasury, treasuryWallet } from './treasury'

const OWNER: Address = '0x1111111111111111111111111111111111111111'
const AGENT: Address = '0x2222222222222222222222222222222222222222'
const PERMIT2 = '0x000000000022D473030F116dDEE9F6B43aC78BA3'
const fake = (multicall = vi.fn().mockResolvedValue([0n, 0n, 0n, 0n, 0n, 0n, 0n])) => ({ client: { multicall } as Pick<Reader, 'multicall'>, multicall })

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
  it('reads balances and four allowances in one multicall and shapes their displayed values', async () => {
    const { client, multicall } = fake(vi.fn().mockResolvedValue([parseUnits('0.12345', 18), parseUnits('12.5', 18), 0n, parseUnits('25', 18), 0n, 1n, 2n ** 255n]))
    expect(await readTreasury(AGENT, client)).toEqual({ status: 'ok', wallet: AGENT, balances: [
      { symbol: 'BNB', amount: '0.1235', exact: '0.12345' },
      { symbol: 'USDT', amount: '12.5', exact: '12.5' },
      { symbol: 'USDC', amount: '0', exact: '0' },
    ], allowances: [
      { token: 'USDT', spender: 'escrow', amount: '25', unlimited: false },
      { token: 'USDT', spender: 'permit2', amount: '0', unlimited: false },
      { token: 'USDC', spender: 'escrow', amount: '< 0.01', unlimited: false },
      { token: 'USDC', spender: 'permit2', amount: formatTreasuryBalance(2n ** 255n, 'USDC'), unlimited: true },
    ] })
    expect(multicall).toHaveBeenCalledOnce()
    expect(multicall).toHaveBeenCalledWith({
      allowFailure: false, batchSize: 0,
      contracts: [
        expect.objectContaining({ address: bsc.contracts.multicall3.address, functionName: 'getEthBalance', args: [AGENT] }),
        { address: USDT, abi: erc20Abi, functionName: 'balanceOf', args: [AGENT] },
        { address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [AGENT] },
        { address: USDT, abi: erc20Abi, functionName: 'allowance', args: [AGENT, APEX.commerce] },
        { address: USDT, abi: erc20Abi, functionName: 'allowance', args: [AGENT, PERMIT2] },
        { address: USDC, abi: erc20Abi, functionName: 'allowance', args: [AGENT, APEX.commerce] },
        { address: USDC, abi: erc20Abi, functionName: 'allowance', args: [AGENT, PERMIT2] },
      ],
    })
  })

  it('marks only allowances at or above 2^255 as unlimited', async () => {
    const { client } = fake(vi.fn().mockResolvedValue([0n, 0n, 0n, 2n ** 255n - 1n, 2n ** 255n, 2n ** 256n - 1n, 0n]))
    const result = await readTreasury(AGENT, client)
    expect(result.status).toBe('ok')
    if (result.status === 'ok') expect(result.allowances.map((allowance) => allowance.unlimited)).toEqual([false, true, true, false])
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

  it.each([[0n], [0n, 0n, 0n], [0n, -1n, 0n, 0n, 0n, 0n, 0n], [0n, 0n, 0n, undefined, 0n, 0n, 0n], [0n, 0n, 0n, 0n, '0', 0n, 0n], [0n, 0n, 0n, 0n, 0n, -1n, 0n], [0n, 0n, 0n, 0n, 0n, 0n, { status: 'failure' }]])('rejects incomplete or malformed responses: %s', async (...values) => {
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
