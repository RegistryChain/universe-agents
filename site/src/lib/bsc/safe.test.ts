import {
  ContractFunctionExecutionError, ContractFunctionZeroDataError, ContractFunctionRevertedError,
  decodeFunctionData, encodePacked, getAddress, keccak256, pad, parseUnits, type Address, type Hex,
} from 'viem'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { USDC, USDT } from './config'
import {
  SAFE_BSC, SAFE_PROXY_CREATION_CODE, NATIVE, SENTINEL, allowanceModuleAbi, safeAbi, safeProxyFactoryAbi, multiSendAbi,
  treasuryAddress, createTreasuryCall, safeExecCall, setupLimitsCall, setAllowanceCall, pauseCall,
  removeDelegateCall, disableModuleCall, spendCall, readEnforced, type EnforcedClient, type SafeCall,
} from './safe'

const OWNER = '0x9836825c48713Acc7fC27E2E1674e96ea56F7e4F'
const AGENT = '0x2222222222222222222222222222222222222222'
const OTHER = '0x3333333333333333333333333333333333333333'
const SAFE = '0xCc6FD257b8191247D4A31d195db615e672388027'
const ID = 341553n
const units = (n: string) => parseUnits(n, 18)
const success = (result: unknown) => ({ status: 'success', result })
const failure = { status: 'failure', error: new Error('RPC failed') }
const initial = (enabled = true) => [[OWNER], 1n, enabled, SAFE_BSC.safeL2Singleton, 123n].map(success)
const fake = (multicall = vi.fn()) => ({ client: { multicall } as EnforcedClient, multicall })
function empty(safe: Address = SAFE) {
  return [...['getOwners', 'getThreshold', 'isModuleEnabled', 'masterCopy'].map((functionName) => ({
    status: 'failure', error: new ContractFunctionExecutionError(new ContractFunctionZeroDataError({ functionName }), { abi: safeAbi, functionName, contractAddress: safe, args: functionName === 'isModuleEnabled' ? [SAFE_BSC.allowanceModule] : [] }),
  })), success(123n)]
}
function populated(values = [[units('50'), units('30'), 1440n, 100n, 3n], [units('7'), 0n, 10080n, 100n, 1n], [units('0.5'), units('0.2'), 90n, 100n, 2n]]) {
  return fake(vi.fn().mockResolvedValueOnce(initial()).mockResolvedValueOnce([success([[AGENT, OTHER], 0])])
    .mockResolvedValueOnce([success([USDT, USDC]), success([NATIVE])]).mockResolvedValueOnce(values.map(success)))
}
function inner(call: SafeCall) {
  expect(call.to).toBe(SAFE)
  const result = decodeFunctionData({ abi: safeAbi, data: call.data })
  if (result.functionName !== 'execTransaction') throw new Error('Expected Safe execution')
  expect(result.args.slice(4, 9)).toEqual([0n, 0n, 0n, NATIVE, NATIVE])
  expect(result.args[9]).toBe(`${pad(OWNER).toLowerCase()}${pad('0x00').slice(2)}01`)
  return { to: result.args[0], value: result.args[1], data: result.args[2], operation: result.args[3] }
}
function unpack(data: Hex): SafeCall[] {
  const calls: SafeCall[] = []
  let offset = 2
  while (offset < data.length) {
    expect(data.slice(offset, offset + 2)).toBe('00')
    const to = getAddress(`0x${data.slice(offset + 2, offset + 42)}`)
    const value = BigInt(`0x${data.slice(offset + 42, offset + 106)}`)
    const size = Number(BigInt(`0x${data.slice(offset + 106, offset + 170)}`))
    calls.push({ to, value, data: `0x${data.slice(offset + 170, offset + 170 + size * 2)}` })
    offset += 170 + size * 2
  }
  expect(offset).toBe(data.length)
  return calls
}
afterEach(() => vi.useRealTimers())

describe('deterministic treasury', () => {
  it('pins the factory bytecode hash and mainnet test vector', () => {
    expect((SAFE_PROXY_CREATION_CODE.length - 2) / 2).toBe(486)
    expect(keccak256(SAFE_PROXY_CREATION_CODE)).toBe('0x1856e0ee08399d74e0ea0b03adca210aeade6f748969ac023cdcb4dd62dcaf5f')
    expect(treasuryAddress(OWNER, ID)).toBe(SAFE)
    expect(treasuryAddress(OTHER, ID)).not.toBe(SAFE)
    expect(treasuryAddress(OWNER, ID + 1n)).not.toBe(SAFE)
  })
  it('encodes the factory, initializer and domain-separated nonce', () => {
    const call = createTreasuryCall(OWNER, ID)
    expect(call.to).toBe(SAFE_BSC.proxyFactory)
    const decoded = decodeFunctionData({ abi: safeProxyFactoryAbi, data: call.data })
    expect(decoded.functionName).toBe('createProxyWithNonce')
    if (decoded.functionName !== 'createProxyWithNonce') throw new Error('Wrong function')
    expect(decoded.args[0]).toBe(SAFE_BSC.safeL2Singleton)
    expect(decoded.args[2]).toBe(BigInt(keccak256(encodePacked(['string', 'uint256'], ['openagent.ing treasury v1', ID]))))
    expect(decodeFunctionData({ abi: safeAbi, data: decoded.args[1] })).toEqual({ functionName: 'setup', args: [[OWNER], 1n, NATIVE, '0x', SAFE_BSC.fallbackHandler, NATIVE, 0n, NATIVE] })
  })
})

describe('owner and agent encoders', () => {
  it('encodes one owner call and the sender-approved signature', () => {
    expect(inner(safeExecCall(SAFE, OWNER, { to: OTHER, data: '0x1234', value: 7n }, 0))).toEqual({ to: OTHER, data: '0x1234', value: 7n, operation: 0 })
  })
  it.each([false, true])('sets up atomic limits, module already enabled = %s', (enabled) => {
    const call = inner(setupLimitsCall(SAFE, OWNER, AGENT, [
      { token: USDT, amount: units('50'), resetMinutes: 1440 },
      { token: USDC, amount: units('7'), resetMinutes: 10080 },
      { token: NATIVE, amount: units('0.5'), resetMinutes: 90 },
    ], enabled))
    expect(call.operation).toBe(1)
    expect(call.to).toBe(SAFE_BSC.multiSendCallOnly)
    expect(call.value).toBe(0n)
    const multi = decodeFunctionData({ abi: multiSendAbi, data: call.data })
    const calls = unpack(multi.args[0])
    expect(calls).toHaveLength(enabled ? 4 : 5)
    if (!enabled) {
      const enable = calls.shift()!
      expect(enable.to).toBe(SAFE)
      expect(decodeFunctionData({ abi: safeAbi, data: enable.data })).toEqual({ functionName: 'enableModule', args: [SAFE_BSC.allowanceModule] })
    }
    expect(calls.every((entry) => entry.to === SAFE_BSC.allowanceModule && entry.value === 0n)).toBe(true)
    expect(calls.map((entry) => decodeFunctionData({ abi: allowanceModuleAbi, data: entry.data }))).toEqual([
      { functionName: 'addDelegate', args: [AGENT] },
      { functionName: 'setAllowance', args: [AGENT, USDT, units('50'), 1440, 0] },
      { functionName: 'setAllowance', args: [AGENT, USDC, units('7'), 10080, 0] },
      { functionName: 'setAllowance', args: [AGENT, NATIVE, units('0.5'), 90, 0] },
    ])
  })
  it('wraps change, pause and revoke for the owner; revocation always clears allowances', () => {
    const calls = [setAllowanceCall(SAFE, OWNER, AGENT, USDT, 12n, 90), pauseCall(SAFE, OWNER, AGENT, USDT, 90), removeDelegateCall(SAFE, OWNER, AGENT)]
    expect(calls.map((call) => {
      const decoded = inner(call)
      expect(decoded.to).toBe(SAFE_BSC.allowanceModule)
      expect(decoded.operation).toBe(0)
      return decodeFunctionData({ abi: allowanceModuleAbi, data: decoded.data })
    })).toEqual([
      { functionName: 'setAllowance', args: [AGENT, USDT, 12n, 90, 0] },
      { functionName: 'setAllowance', args: [AGENT, USDT, 0n, 90, 0] },
      { functionName: 'removeDelegate', args: [AGENT, true] },
    ])
  })
  it('uses the supplied predecessor for disabling the module', () => {
    const call = inner(disableModuleCall(SAFE, OWNER, SENTINEL))
    expect(call.to).toBe(SAFE)
    expect(call.operation).toBe(0)
    expect(decodeFunctionData({ abi: safeAbi, data: call.data })).toEqual({ functionName: 'disableModule', args: [SENTINEL, SAFE_BSC.allowanceModule] })
  })
  it('spends as the delegate without a signature or gas refund', () => {
    const call = spendCall(SAFE, NATIVE, OTHER, 123n, AGENT)
    expect(call.to).toBe(SAFE_BSC.allowanceModule)
    expect(call.value).toBeUndefined()
    expect(decodeFunctionData({ abi: allowanceModuleAbi, data: call.data })).toEqual({ functionName: 'executeAllowanceTransfer', args: [SAFE, NATIVE, OTHER, 123n, NATIVE, 0n, AGENT, '0x'] })
  })
  it.each([-1n, 2n ** 96n])('rejects an out-of-range amount %s', (amount) => {
    expect(() => setAllowanceCall(SAFE, OWNER, AGENT, USDT, amount, 1440)).toThrow('uint96')
    expect(() => setupLimitsCall(SAFE, OWNER, AGENT, [{ token: USDT, amount, resetMinutes: 1440 }], false)).toThrow('uint96')
    expect(() => spendCall(SAFE, USDT, OTHER, amount, AGENT)).toThrow('uint96')
  })
  it.each([0, -1, 65536, 1.5, NaN])('rejects an invalid reset period %s', (resetMinutes) => {
    expect(() => setAllowanceCall(SAFE, OWNER, AGENT, USDT, 1n, resetMinutes)).toThrow('whole minutes')
    expect(() => pauseCall(SAFE, OWNER, AGENT, USDT, resetMinutes)).toThrow('whole minutes')
  })
  it('accepts uint96 and period boundaries', () => {
    expect(() => setAllowanceCall(SAFE, OWNER, AGENT, USDT, 2n ** 96n - 1n, 65535)).not.toThrow()
    expect(() => setAllowanceCall(SAFE, OWNER, AGENT, USDT, 0n, 1)).not.toThrow()
  })
  it.each([NATIVE, 'invalid'] as Address[])('rejects a missing or invalid delegate %s', (agent) => {
    for (const action of [() => setupLimitsCall(SAFE, OWNER, agent, [], false), () => setAllowanceCall(SAFE, OWNER, agent, USDT, 1n, 1), () => pauseCall(SAFE, OWNER, agent, USDT, 1), () => removeDelegateCall(SAFE, OWNER, agent), () => spendCall(SAFE, USDT, OTHER, 1n, agent)]) expect(action).toThrow('non-zero wallet address')
  })
  it('keeps the spending key apart from the owner and limits setup tokens', () => {
    expect(() => setupLimitsCall(SAFE, OWNER, OWNER.toLowerCase() as Address, [], false)).toThrow('apart')
    expect(() => setupLimitsCall(SAFE, OWNER, AGENT, [{ token: OTHER, amount: 1n, resetMinutes: 1 }], false)).toThrow('BNB, USDT or USDC')
    expect(() => safeExecCall(SAFE, OWNER, { to: OTHER, data: '0x' }, 1)).toThrow('MultiSendCallOnly')
  })
})

describe('readEnforced', () => {
  it('returns none in one multicall only for empty successful getter returns', async () => {
    const { client, multicall } = fake(vi.fn().mockResolvedValue(empty()))
    expect(await readEnforced(OWNER, ID, AGENT, client)).toEqual({ status: 'none', safe: SAFE })
    expect(multicall).toHaveBeenCalledOnce()
    expect(multicall.mock.calls[0][0]).toMatchObject({ allowFailure: true, batchSize: 0 })
  })
  it('never turns RPC failure, reverted calls, partial or malformed responses into none', async () => {
    const reverted = { status: 'failure', error: new ContractFunctionExecutionError(new ContractFunctionRevertedError({ abi: safeAbi, functionName: 'getOwners', data: '0x' }), { abi: safeAbi, functionName: 'getOwners', contractAddress: SAFE }) }
    const outer = { status: 'failure', error: new ContractFunctionExecutionError(new ContractFunctionZeroDataError({ functionName: 'aggregate3' }), { abi: [], functionName: 'aggregate3', contractAddress: OTHER }) }
    for (const entries of [[failure, failure, failure, failure, failure], [reverted, reverted, reverted, reverted, success(123n)], [outer, outer, outer, outer, outer], [...empty().slice(0, 3), success(SAFE_BSC.safeL2Singleton), success(123n)], [empty()[0], ...initial().slice(1)], [initial()[0]], [success([]), ...initial().slice(1)]]) {
      const { client } = fake(vi.fn().mockResolvedValue(entries))
      expect(await readEnforced(OWNER, ID, AGENT, client)).toEqual({ status: 'unavailable', safe: SAFE })
    }
    expect(await readEnforced(OWNER, ID, AGENT, fake(vi.fn().mockRejectedValue(new Error('network'))).client)).toEqual({ status: 'unavailable', safe: SAFE })
  })
  it('reads two delegates and three tokens at the initial block with exact and display amounts', async () => {
    const { client, multicall } = populated()
    const result = await readEnforced(OWNER, ID, AGENT, client)
    expect(result).toMatchObject({ status: 'ok', safe: SAFE, owners: [OWNER], threshold: 1, moduleEnabled: true })
    if (result.status !== 'ok') throw new Error('Expected limits')
    expect(result.delegates.map(({ delegate, isAgentWallet }) => ({ delegate, isAgentWallet }))).toEqual([{ delegate: AGENT, isAgentWallet: true }, { delegate: OTHER, isAgentWallet: false }])
    expect(result.delegates[0].limits[0]).toEqual({ token: 'USDT', tokenAddress: USDT, decimals: 18, amount: '50', amountExact: '50', spent: '30', spentExact: '30', left: '20', leftExact: '20', resetMinutes: 1440, nextResetAt: 92400, transfers: 2, paused: false })
    expect(result.delegates[0].limits[1]).toMatchObject({ token: 'USDC', amount: '7', resetMinutes: 10080 })
    expect(result.delegates[1].limits[0]).toMatchObject({ token: 'BNB', amount: '0.5', spent: '0.2', left: '0.3', resetMinutes: 90 })
    for (const [parameters] of multicall.mock.calls.slice(1)) expect(parameters).toMatchObject({ blockNumber: 123n, allowFailure: true, batchSize: 0 })
  })
  it('handles paused and lowered limits with retained spent, and a one-time allowance', async () => {
    const { client } = populated([[0n, units('30'), 1440n, 100n, 3n], [units('10'), units('30'), 90n, 100n, 3n], [1n, 0n, 0n, 100n, 1n]])
    const result = await readEnforced(OWNER, ID, AGENT, client)
    if (result.status !== 'ok') throw new Error('Expected limits')
    expect(result.delegates[0].limits[0]).toMatchObject({ paused: true, amount: '0', spent: '30', left: '0', leftExact: '0' })
    expect(result.delegates[0].limits[1]).toMatchObject({ paused: false, left: '0' })
    expect(result.delegates[1].limits[0]).toMatchObject({ amount: '< 0.0001', amountExact: '0.000000000000000001', resetMinutes: 0, nextResetAt: null, transfers: 0 })
  })
  it('retains a disabled module and an empty delegate list as existing Safe states', async () => {
    const { client } = fake(vi.fn().mockResolvedValueOnce(initial(false)).mockResolvedValueOnce([success([[], 0])]))
    expect(await readEnforced(OWNER, ID, AGENT, client)).toMatchObject({ status: 'ok', moduleEnabled: false, delegates: [] })
  })
  it('fails closed on partial downstream reads and lists above the read bounds', async () => {
    const sequences = [
      [initial(), [failure]],
      [initial(), [success([[AGENT], 1])]],
      [initial(), [success([[AGENT], 0])], [failure]],
      [initial(), [success([[AGENT], 0])], [success(Array(11).fill(USDT))]],
      [initial(), [success([[AGENT], 0])], [success([USDT])], [failure]],
      [initial(), [success([[AGENT], 0])], [success([USDT])], [success([1n, 0n])]],
    ]
    for (const sequence of sequences) {
      const multicall = vi.fn()
      sequence.forEach((value) => multicall.mockResolvedValueOnce(value))
      expect(await readEnforced(OWNER, ID, AGENT, fake(multicall).client)).toEqual({ status: 'unavailable', safe: SAFE })
    }
  })
  it('reads decimals for other tokens instead of assuming 18', async () => {
    const { client } = fake(vi.fn().mockResolvedValueOnce(initial()).mockResolvedValueOnce([success([[AGENT], 0])])
      .mockResolvedValueOnce([success([OTHER])]).mockResolvedValueOnce([success([1250000n, 250000n, 90n, 100n, 1n]), success(6)]))
    const result = await readEnforced(OWNER, ID, AGENT, client)
    if (result.status !== 'ok') throw new Error('Expected limits')
    expect(result.delegates[0].limits[0]).toMatchObject({ token: OTHER, decimals: 6, amount: '1.25', amountExact: '1.25', spent: '0.25', left: '1' })
  })
  it('shares concurrent/cache reads, expires after 60 seconds and isolates delegate labels', async () => {
    vi.useFakeTimers()
    const { client, multicall } = fake(vi.fn().mockResolvedValue(empty()))
    const pending = readEnforced(OWNER, ID, AGENT, client)
    expect(readEnforced(OWNER, ID, AGENT, client)).toBe(pending)
    await pending
    await vi.advanceTimersByTimeAsync(59999)
    await readEnforced(OWNER, ID, AGENT, client)
    expect(multicall).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(1)
    await readEnforced(OWNER, ID, AGENT, client)
    await readEnforced(OWNER, ID, OTHER, client)
    expect(multicall).toHaveBeenCalledTimes(3)
  })
  it('bounds the cache to 256 entries', async () => {
    const { client, multicall } = fake(vi.fn().mockRejectedValue(new Error('unavailable')))
    for (let i = 0; i < 257; i++) await readEnforced(OWNER, BigInt(i), AGENT, client)
    await readEnforced(OWNER, 0n, AGENT, client)
    expect(multicall).toHaveBeenCalledTimes(258)
  })
  it('uses one five-second deadline across stages and starts no later calls after timeout', async () => {
    vi.useFakeTimers()
    let finish!: (value: unknown) => void
    const { client, multicall } = fake(vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve(initial()), 3000)))
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve })))
    const result = readEnforced(OWNER, ID, AGENT, client)
    await vi.advanceTimersByTimeAsync(4999)
    expect(multicall).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(await result).toEqual({ status: 'unavailable', safe: SAFE })
    finish([success([[AGENT], 0])])
    await vi.advanceTimersByTimeAsync(1)
    expect(multicall).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('handles an invalid owner without throwing into the page', async () => {
    const { client, multicall } = fake()
    expect(await readEnforced('', ID, AGENT, client)).toEqual({ status: 'unavailable', safe: NATIVE })
    expect(multicall).not.toHaveBeenCalled()
  })
})

describe('treasury management encoders', () => {
  it('enables the same module through the owner Safe transaction', async () => {
    const { enableModuleCall } = await import('./safe')
    const call = inner(enableModuleCall(SAFE, OWNER))
    expect(call.to).toBe(SAFE)
    expect(decodeFunctionData({ abi: safeAbi, data: call.data })).toEqual({ functionName: 'enableModule', args: [SAFE_BSC.allowanceModule] })
  })
  it('encodes exact token deposits and owner withdrawals, and plain BNB transfers', async () => {
    const { transferCall, withdrawCall } = await import('./safe')
    const { erc20Abi } = await import('viem')
    for (const token of [USDT, USDC]) {
      const deposit = transferCall(token, SAFE, units('3'))
      expect(deposit.to).toBe(token)
      expect(decodeFunctionData({ abi: erc20Abi, data: deposit.data })).toEqual({ functionName: 'transfer', args: [SAFE, units('3')] })
      const withdrawal = inner(withdrawCall(SAFE, OWNER, token, units('2')))
      expect(withdrawal.to).toBe(token)
      expect(withdrawal.operation).toBe(0)
      expect(decodeFunctionData({ abi: erc20Abi, data: withdrawal.data })).toEqual({ functionName: 'transfer', args: [OWNER, units('2')] })
    }
    expect(transferCall(NATIVE, SAFE, 3n)).toEqual({ to: SAFE, data: '0x', value: 3n })
    expect(inner(withdrawCall(SAFE, OWNER, NATIVE, 2n))).toEqual({ to: OWNER, data: '0x', value: 2n, operation: 0 })
    for (const amount of [0n, -1n, 2n ** 256n]) expect(() => transferCall(USDT, SAFE, amount)).toThrow()
    expect(() => transferCall(OTHER, SAFE, 1n)).toThrow()
    expect(() => transferCall(USDT, NATIVE, 1n)).toThrow()
  })
  it('pauses every allowance atomically, preserving each period including one-time allowances', async () => {
    const { pauseKeyCall } = await import('./safe')
    const call = inner(pauseKeyCall(SAFE, OWNER, AGENT, [{ token: USDT, resetMinutes: 1440 }, { token: NATIVE, resetMinutes: 0 }]))
    expect(call.to).toBe(SAFE_BSC.multiSendCallOnly)
    expect(call.operation).toBe(1)
    const calls = unpack(decodeFunctionData({ abi: multiSendAbi, data: call.data }).args[0])
    expect(calls.map((entry) => decodeFunctionData({ abi: allowanceModuleAbi, data: entry.data }))).toEqual([
      { functionName: 'setAllowance', args: [AGENT, USDT, 0n, 1440, 0] },
      { functionName: 'setAllowance', args: [AGENT, NATIVE, 0n, 0, 0] },
    ])
    expect(() => pauseKeyCall(SAFE, OWNER, AGENT, [])).toThrow()
    expect(() => pauseKeyCall(SAFE, OWNER, AGENT, [{ token: USDT, resetMinutes: -1 }])).toThrow()
  })
})

it.skipIf(process.env.RUN_TREASURY_MAINNET !== '1')('simulates treasury lifecycle on BNB mainnet without sending transactions', async () => {
  const { client } = await import('./config')
  const { enableModuleCall, pauseKeyCall, transferCall, withdrawCall } = await import('./safe')
  const { decodeFunctionResult, encodeFunctionData, erc20Abi } = await import('viem')
  const whale = '0xF977814e90dA44bFA03b6295A0616a897441aceC'
  expect(treasuryAddress(OWNER, ID)).toBe(SAFE)
  expect(await client.getCode({ address: SAFE })).toBeUndefined()
  const allowance = { to: SAFE_BSC.allowanceModule, data: encodeFunctionData({ abi: allowanceModuleAbi, functionName: 'getTokenAllowance', args: [SAFE, AGENT, USDT] }) }
  const ownerBalance = { to: USDT, data: encodeFunctionData({ abi: erc20Abi, functionName: 'balanceOf', args: [OWNER] }) }
  const steps: { label: string; call: SafeCall; account: Address; fails: boolean }[] = []
  const add = (label: string, call: SafeCall, account: Address = OWNER, fails = false) => steps.push({ label, call, account, fails })
  add('create', createTreasuryCall(OWNER, ID))
  add('setup', setupLimitsCall(SAFE, OWNER, AGENT, [{ token: USDT, amount: units('50'), resetMinutes: 1440 }, { token: USDC, amount: units('50'), resetMinutes: 1440 }, { token: NATIVE, amount: units('0.05'), resetMinutes: 1440 }], false))
  add('deposit USDT', transferCall(USDT, SAFE, units('100')), whale)
  add('deposit USDC', transferCall(USDC, SAFE, units('100')), '0x8894E0a0c962CB723c1976a4421c95949bE2D4E3')
  add('deposit BNB', transferCall(NATIVE, SAFE, units('1')))
  add('spend inside USDT limit', spendCall(SAFE, USDT, OTHER, units('30'), AGENT), AGENT)
  add('spend over USDT limit refused', spendCall(SAFE, USDT, OTHER, units('30'), AGENT), AGENT, true)
  add('spend USDC', spendCall(SAFE, USDC, OTHER, units('1'), AGENT), AGENT)
  add('spend BNB', spendCall(SAFE, NATIVE, OTHER, units('0.01'), AGENT), AGENT)
  add('allowance before off', allowance)
  add('module off', disableModuleCall(SAFE, OWNER, SENTINEL))
  add('spend while off refused', spendCall(SAFE, USDT, OTHER, units('1'), AGENT), AGENT, true)
  add('allowance while off', allowance)
  add('module on', enableModuleCall(SAFE, OWNER))
  add('allowance after on', allowance)
  add('spend after on', spendCall(SAFE, USDT, OTHER, units('1'), AGENT), AGENT)
  add('pause whole key', pauseKeyCall(SAFE, OWNER, AGENT, [{ token: USDT, resetMinutes: 1440 }, { token: USDC, resetMinutes: 1440 }, { token: NATIVE, resetMinutes: 1440 }]))
  add('spend while paused refused', spendCall(SAFE, USDT, OTHER, units('1'), AGENT), AGENT, true)
  add('change limit', setAllowanceCall(SAFE, OWNER, AGENT, USDT, units('60'), 1440))
  add('revoke', removeDelegateCall(SAFE, OWNER, AGENT))
  add('spend after revoke refused', spendCall(SAFE, USDT, OTHER, units('1'), AGENT), AGENT, true)
  add('allowance after revoke', allowance)
  add('owner USDT before withdrawal', ownerBalance)
  add('withdraw USDT', withdrawCall(SAFE, OWNER, USDT, units('10')))
  add('owner USDT after withdrawal', ownerBalance)
  add('withdraw USDC', withdrawCall(SAFE, OWNER, USDC, units('10')))
  add('withdraw BNB', withdrawCall(SAFE, OWNER, NATIVE, units('0.1')))
  const [block] = await client.simulateBlocks({ blocks: [{ stateOverrides: [{ address: OWNER, balance: units('100') }, { address: AGENT, balance: units('1') }], calls: steps.map(({ call, account }) => ({ account, to: call.to, data: call.data, value: call.value })) }], validation: false })
  for (const [index, step] of steps.entries()) expect(block.calls[index].status, step.label).toBe(step.fails ? 'failure' : 'success')
  const data = (label: string) => block.calls[steps.findIndex((step) => step.label === label)].data
  expect(data('allowance while off')).toBe(data('allowance before off'))
  expect(data('allowance after on')).toBe(data('allowance before off'))
  expect(decodeFunctionResult({ abi: allowanceModuleAbi, functionName: 'getTokenAllowance', data: data('allowance after on') }).slice(0, 3)).toEqual([units('50'), units('30'), 1440n])
  expect(decodeFunctionResult({ abi: allowanceModuleAbi, functionName: 'getTokenAllowance', data: data('allowance after revoke') })[0]).toBe(0n)
  const before = decodeFunctionResult({ abi: erc20Abi, functionName: 'balanceOf', data: data('owner USDT before withdrawal') })
  const after = decodeFunctionResult({ abi: erc20Abi, functionName: 'balanceOf', data: data('owner USDT after withdrawal') })
  expect(after - before).toBe(units('10'))
  console.info(`Mainnet simulation: ${steps.length} steps passed; Safe ${SAFE}; off/on preserves allowance, spent, reset and nonce. No transaction sent.`)
}, 60_000)
