import {
  ContractFunctionExecutionError, ContractFunctionZeroDataError, concat, encodeFunctionData,
  encodePacked, erc20Abi, formatUnits, getAddress, getCreate2Address, isAddress, keccak256,
  pad, parseAbi, type Address, type Hex,
} from 'viem'
import { bsc } from 'viem/chains'

import { client as bscClient, USDC, USDT, type Reader } from './config'
import { formatTreasuryBalance } from './treasury'

export const SAFE_BSC = {
  allowanceModule: '0xCFbFaC74C26F8647cBDb8c5caf80BB5b32E43134', // v0.1.0, no admin, not upgradeable, Sourcify exact match
  safeL2Singleton: '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762', // SafeL2 v1.4.1
  proxyFactory: '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67', // SafeProxyFactory v1.4.1
  fallbackHandler: '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99', // CompatibilityFallbackHandler v1.4.1
  multiSendCallOnly: '0x9641d764fc13c8B624c04430C7356C1C7C8102e2', // MultiSendCallOnly v1.4.1
} as const
export const SENTINEL = '0x0000000000000000000000000000000000000001' // Safe's linked-list head, for disableModule / getModulesPaginated
export const NATIVE = '0x0000000000000000000000000000000000000000' // the Allowance Module's token for BNB

export const safeProxyFactoryAbi = parseAbi([
  'function createProxyWithNonce(address singleton, bytes initializer, uint256 saltNonce) returns (address proxy)',
  'function proxyCreationCode() pure returns (bytes)',
  'event ProxyCreation(address indexed proxy, address singleton)',
])

export const safeAbi = parseAbi([
  'function setup(address[] owners, uint256 threshold, address to, bytes data, address fallbackHandler, address paymentToken, uint256 payment, address paymentReceiver)',
  'function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures) payable returns (bool success)',
  'function enableModule(address module)',
  'function disableModule(address prevModule, address module)',
  'function isModuleEnabled(address module) view returns (bool)',
  'function getModulesPaginated(address start, uint256 pageSize) view returns (address[] array, address next)',
  'function getOwners() view returns (address[])',
  'function masterCopy() view returns (address)',
  'function getThreshold() view returns (uint256)',
  'function nonce() view returns (uint256)',
  'function isOwner(address owner) view returns (bool)',
  'event ExecutionSuccess(bytes32 indexed txHash, uint256 payment)',
])

export const multiSendAbi = parseAbi(['function multiSend(bytes transactions) payable'])

export const allowanceModuleAbi = parseAbi([
  // owner, called by the Safe (inside execTransaction)
  'function addDelegate(address delegate)',
  'function removeDelegate(address delegate, bool removeAllowances)',
  'function setAllowance(address delegate, address token, uint96 allowanceAmount, uint16 resetTimeMin, uint32 resetBaseMin)',
  'function resetAllowance(address delegate, address token)',
  'function deleteAllowance(address delegate, address token)',
  // agent: msg.sender = delegate, empty signature
  'function executeAllowanceTransfer(address safe, address token, address to, uint96 amount, address paymentToken, uint96 payment, address delegate, bytes signature)',
  // anyone
  'function getDelegates(address safe, uint48 start, uint8 pageSize) view returns (address[] results, uint48 next)',
  'function getTokens(address safe, address delegate) view returns (address[])',
  'function getTokenAllowance(address safe, address delegate, address token) view returns (uint256[5])', // [amount, spent, resetTimeMin, lastResetMin, nonce]
  'function NAME() view returns (string)',
  'function VERSION() view returns (string)',
  'event AddDelegate(address indexed safe, address delegate)',
  'event RemoveDelegate(address indexed safe, address delegate)',
  'event SetAllowance(address indexed safe, address delegate, address token, uint96 allowanceAmount, uint16 resetTime)',
  'event ResetAllowance(address indexed safe, address delegate, address token)',
  'event DeleteAllowance(address indexed safe, address delegate, address token)',
  'event ExecuteAllowanceTransfer(address indexed safe, address delegate, address token, address to, uint96 value, uint16 nonce)',
  'event PayAllowanceTransfer(address indexed safe, address delegate, address paymentToken, address paymentReceiver, uint96 payment)',
])

// Read from the v1.4.1 BSC factory on 2026-12-09; pinned so prediction needs no RPC.
export const SAFE_PROXY_CREATION_CODE: Hex = '0x608060405234801561001057600080fd5b506040516101e63803806101e68339818101604052602081101561003357600080fd5b8101908080519060200190929190505050600073ffffffffffffffffffffffffffffffffffffffff168173ffffffffffffffffffffffffffffffffffffffff1614156100ca576040517f08c379a00000000000000000000000000000000000000000000000000000000081526004018080602001828103825260228152602001806101c46022913960400191505060405180910390fd5b806000806101000a81548173ffffffffffffffffffffffffffffffffffffffff021916908373ffffffffffffffffffffffffffffffffffffffff1602179055505060ab806101196000396000f3fe608060405273ffffffffffffffffffffffffffffffffffffffff600054167fa619486e0000000000000000000000000000000000000000000000000000000060003514156050578060005260206000f35b3660008037600080366000845af43d6000803e60008114156070573d6000fd5b3d6000f3fea264697066735822122003d1488ee65e08fa41e58e888a9865554c535f2c77126a82cb4c0f917f31441364736f6c63430007060033496e76616c69642073696e676c65746f6e20616464726573732070726f7669646564'
export const LIMIT_TOKENS = { BNB: NATIVE, USDT, USDC } as const
export type SafeCall = { to: Address; data: Hex; value?: bigint }
export type LimitInput = { token: Address; amount: bigint; resetMinutes: number }
export type EnforcedClient = Pick<Reader, 'multicall'>
export type EnforcedLimit = {
  token: 'BNB' | 'USDT' | 'USDC' | Address; tokenAddress: Address; decimals: number
  amount: string; amountExact: string; spent: string; spentExact: string; left: string; leftExact: string
  resetMinutes: number; nextResetAt: number | null; transfers: number; paused: boolean
}
export type EnforcedResult =
  | { status: 'none'; safe: Address }
  | { status: 'unavailable'; safe: Address }
  | { status: 'ok'; safe: Address; owners: Address[]; threshold: number; moduleEnabled: boolean
      delegates: { delegate: Address; isAgentWallet: boolean; limits: EnforcedLimit[] }[] }

function nonzeroAddress(value: string, label: string): Address {
  if (!isAddress(value, { strict: false }) || value.toLowerCase() === NATIVE) throw new Error(`${label} must be a non-zero wallet address.`)
  return getAddress(value.toLowerCase())
}
function checkAmount(amount: bigint) {
  if (typeof amount !== 'bigint' || amount < 0n || amount >= 2n ** 96n) throw new Error('The amount must fit an unsigned 96-bit integer (uint96).')
}
function checkPeriod(minutes: number) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 65_535) throw new Error('The reset period must be between 1 and 65,535 whole minutes.')
}
function creation(owner: Address, agentId: bigint) {
  const initializer = encodeFunctionData({ abi: safeAbi, functionName: 'setup', args: [
    [nonzeroAddress(owner, 'The owner')], 1n, NATIVE, '0x', SAFE_BSC.fallbackHandler, NATIVE, 0n, NATIVE,
  ] })
  const saltNonce = BigInt(keccak256(encodePacked(['string', 'uint256'], ['openagent.ing treasury v1', agentId])))
  return { initializer, saltNonce }
}
export function treasuryAddress(owner: Address, agentId: bigint): Address {
  const { initializer, saltNonce } = creation(owner, agentId)
  return getCreate2Address({ from: SAFE_BSC.proxyFactory,
    salt: keccak256(encodePacked(['bytes32', 'uint256'], [keccak256(initializer), saltNonce])),
    bytecode: concat([SAFE_PROXY_CREATION_CODE, pad(SAFE_BSC.safeL2Singleton)]),
  })
}
export function createTreasuryCall(owner: Address, agentId: bigint): SafeCall {
  const { initializer, saltNonce } = creation(owner, agentId)
  return { to: SAFE_BSC.proxyFactory, data: encodeFunctionData({ abi: safeProxyFactoryAbi, functionName: 'createProxyWithNonce', args: [SAFE_BSC.safeL2Singleton, initializer, saltNonce] }) }
}
/** The transaction sender must be this owner, and the Safe must have threshold 1. */
export function safeExecCall(safe: Address, owner: Address, inner: SafeCall, operation: 0 | 1): SafeCall {
  const signature = concat([pad(nonzeroAddress(owner, 'The owner')), pad('0x00'), '0x01'])
  if (operation === 1 && (inner.to.toLowerCase() !== SAFE_BSC.multiSendCallOnly.toLowerCase() || (inner.value ?? 0n) !== 0n)) throw new Error('Batch execution must use MultiSendCallOnly with zero value.')
  return { to: safe, data: encodeFunctionData({ abi: safeAbi, functionName: 'execTransaction', args: [inner.to, inner.value ?? 0n, inner.data, operation, 0n, 0n, 0n, NATIVE, NATIVE, signature] }) }
}
function allowanceCall(agent: Address, token: Address, amount: bigint, resetMinutes: number): SafeCall {
  nonzeroAddress(agent, 'The agent')
  checkAmount(amount)
  checkPeriod(resetMinutes)
  return { to: SAFE_BSC.allowanceModule, data: encodeFunctionData({ abi: allowanceModuleAbi, functionName: 'setAllowance', args: [agent, token, amount, resetMinutes, 0] }) }
}
export function setupLimitsCall(safe: Address, owner: Address, agent: Address, limits: readonly LimitInput[], moduleEnabled: boolean): SafeCall {
  nonzeroAddress(agent, 'The agent')
  if (agent.toLowerCase() === owner.toLowerCase()) throw new Error('Keep the treasury owner and the agent spending key apart: choose a different agent wallet.')
  const calls: SafeCall[] = moduleEnabled ? [] : [{ to: safe, data: encodeFunctionData({ abi: safeAbi, functionName: 'enableModule', args: [SAFE_BSC.allowanceModule] }) }]
  calls.push({ to: SAFE_BSC.allowanceModule, data: encodeFunctionData({ abi: allowanceModuleAbi, functionName: 'addDelegate', args: [agent] }) })
  for (const limit of limits) {
    if (!Object.values(LIMIT_TOKENS).some((token) => token.toLowerCase() === limit.token.toLowerCase())) throw new Error('Choose BNB, USDT or USDC on BNB Chain.')
    calls.push(allowanceCall(agent, limit.token, limit.amount, limit.resetMinutes))
  }
  const transactions = concat(calls.map(({ to, data }) => encodePacked(['uint8', 'address', 'uint256', 'uint256', 'bytes'], [0, to, 0n, BigInt((data.length - 2) / 2), data])))
  return safeExecCall(safe, owner, { to: SAFE_BSC.multiSendCallOnly, data: encodeFunctionData({ abi: multiSendAbi, functionName: 'multiSend', args: [transactions] }) }, 1)
}
export function setAllowanceCall(safe: Address, owner: Address, agent: Address, token: Address, amount: bigint, resetMinutes: number): SafeCall {
  return safeExecCall(safe, owner, allowanceCall(agent, token, amount, resetMinutes), 0)
}
export function pauseCall(safe: Address, owner: Address, agent: Address, token: Address, resetMinutes: number): SafeCall {
  return setAllowanceCall(safe, owner, agent, token, 0n, resetMinutes)
}
export function removeDelegateCall(safe: Address, owner: Address, agent: Address): SafeCall {
  nonzeroAddress(agent, 'The agent')
  return safeExecCall(safe, owner, { to: SAFE_BSC.allowanceModule, data: encodeFunctionData({ abi: allowanceModuleAbi, functionName: 'removeDelegate', args: [agent, true] }) }, 0)
}
export function disableModuleCall(safe: Address, owner: Address, prevModule: Address): SafeCall {
  return safeExecCall(safe, owner, { to: safe, data: encodeFunctionData({ abi: safeAbi, functionName: 'disableModule', args: [prevModule, SAFE_BSC.allowanceModule] }) }, 0)
}
export function enableModuleCall(safe: Address, owner: Address): SafeCall {
  return safeExecCall(safe, owner, { to: safe, data: encodeFunctionData({ abi: safeAbi, functionName: 'enableModule', args: [SAFE_BSC.allowanceModule] }) }, 0)
}
export function pauseKeyCall(safe: Address, owner: Address, agent: Address, limits: readonly Pick<LimitInput, 'token' | 'resetMinutes'>[]): SafeCall {
  nonzeroAddress(agent, 'The agent')
  if (!limits.length) throw new Error('This key has no allowances to pause.')
  const transactions = concat(limits.map(({ token, resetMinutes }) => {
    if (resetMinutes !== 0) checkPeriod(resetMinutes)
    const data = encodeFunctionData({ abi: allowanceModuleAbi, functionName: 'setAllowance', args: [agent, token, 0n, resetMinutes, 0] })
    return encodePacked(['uint8', 'address', 'uint256', 'uint256', 'bytes'], [0, SAFE_BSC.allowanceModule, 0n, BigInt((data.length - 2) / 2), data])
  }))
  return safeExecCall(safe, owner, { to: SAFE_BSC.multiSendCallOnly, data: encodeFunctionData({ abi: multiSendAbi, functionName: 'multiSend', args: [transactions] }) }, 1)
}
export function transferCall(token: Address, to: Address, amount: bigint): SafeCall {
  nonzeroAddress(to, 'The recipient')
  if (amount <= 0n || amount >= 2n ** 256n) throw new Error('Enter a positive transfer amount within uint256.')
  if (!Object.values(LIMIT_TOKENS).some((known) => known.toLowerCase() === token.toLowerCase())) throw new Error('Choose BNB, USDT or USDC on BNB Chain.')
  return token === NATIVE ? { to, data: '0x', value: amount }
    : { to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, amount] }) }
}
/** Owners withdraw to the signing wallet; allowance limits do not apply to owners. */
export function withdrawCall(safe: Address, owner: Address, token: Address, amount: bigint): SafeCall {
  return safeExecCall(safe, owner, transferCall(token, owner, amount), 0)
}
export function spendCall(safe: Address, token: Address, to: Address, amount: bigint, agent: Address): SafeCall {
  nonzeroAddress(agent, 'The agent')
  checkAmount(amount)
  return { to: SAFE_BSC.allowanceModule, data: encodeFunctionData({ abi: allowanceModuleAbi, functionName: 'executeAllowanceTransfer', args: [safe, token, to, amount, NATIVE, 0n, agent, '0x'] }) }
}

const caches = new WeakMap<EnforcedClient, Map<string, { until: number; pending: Promise<EnforcedResult> }>>()
const blockAbi = parseAbi(['function getBlockNumber() view returns (uint256)'])
const safeFunctions = ['getOwners', 'getThreshold', 'isModuleEnabled', 'masterCopy'] as const
function emptySafeRead(value: unknown, safe: Address, functionName: string): boolean {
  const entry = value as { status?: string; error?: unknown }
  return entry?.status === 'failure' && entry.error instanceof ContractFunctionExecutionError
    && entry.error.contractAddress?.toLowerCase() === safe.toLowerCase() && entry.error.functionName === functionName
    && entry.error.cause instanceof ContractFunctionZeroDataError
}
function valuesOf(entries: readonly { status: string; result?: unknown }[], length: number): unknown[] {
  if (entries.length !== length || entries.some((entry) => entry.status !== 'success')) throw new Error('Incomplete treasury read')
  return entries.map((entry) => entry.result)
}
function addresses(value: unknown, max: number): Address[] {
  if (!Array.isArray(value) || value.length > max || value.some((item) => typeof item !== 'string' || !isAddress(item, { strict: false }) || item.toLowerCase() === NATIVE)) throw new Error('Invalid address list')
  const result = value.map((item: string) => getAddress(item.toLowerCase()))
  if (new Set(result).size !== result.length) throw new Error('Duplicate address')
  return result
}
function tokenSymbol(token: Address): EnforcedLimit['token'] {
  return token === NATIVE ? 'BNB' : token.toLowerCase() === USDT.toLowerCase() ? 'USDT' : token.toLowerCase() === USDC.toLowerCase() ? 'USDC' : token
}

/** Internal address reader, also usable for read-only verification of existing Safes. */
export async function readEnforcedAt(safe: Address, agentWallet: string, client: EnforcedClient = bscClient): Promise<EnforcedResult> {
  let timer: ReturnType<typeof setTimeout> | undefined
  let expired = false
  const unavailable = { status: 'unavailable', safe } as const
  async function read(): Promise<EnforcedResult> {
    const first = await client.multicall({ allowFailure: true, batchSize: 0, contracts: [
      { address: safe, abi: safeAbi, functionName: 'getOwners' },
      { address: safe, abi: safeAbi, functionName: 'getThreshold' },
      { address: safe, abi: safeAbi, functionName: 'isModuleEnabled', args: [SAFE_BSC.allowanceModule] },
      { address: safe, abi: safeAbi, functionName: 'masterCopy' },
      { address: bsc.contracts.multicall3.address, abi: blockAbi, functionName: 'getBlockNumber' },
    ] })
    if (expired) return unavailable
    // CREATE2 pins the proxy bytecode. masterCopy is answered by that proxy itself, even if
    // its implementation breaks. Successful calls returning empty data on all four getters
    // therefore mean undeployed; reverts and RPC failures have different viem causes.
    // Check the target too: an empty outer Multicall3 response is an RPC failure.
    if (first.length === 5 && safeFunctions.every((name, i) => emptySafeRead(first[i], safe, name)) && first[4].status === 'success' && typeof first[4].result === 'bigint') return { status: 'none', safe }
    const [rawOwners, rawThreshold, moduleEnabled, singleton, blockNumber] = valuesOf(first, 5)
    nonzeroAddress(String(singleton), 'The Safe implementation')
    const owners = addresses(rawOwners, Number.MAX_SAFE_INTEGER)
    if (!owners.length || typeof rawThreshold !== 'bigint' || rawThreshold < 1n || rawThreshold > BigInt(owners.length) || typeof moduleEnabled !== 'boolean' || typeof blockNumber !== 'bigint') return unavailable
    const base = { status: 'ok', safe, owners, threshold: Number(rawThreshold), moduleEnabled } as const
    const delegateRead = await client.multicall({ allowFailure: true, batchSize: 0, blockNumber, contracts: [
      { address: SAFE_BSC.allowanceModule, abi: allowanceModuleAbi, functionName: 'getDelegates', args: [safe, 0, 20] },
    ] })
    if (expired) return unavailable
    const [rawPage] = valuesOf(delegateRead, 1)
    if (!Array.isArray(rawPage) || rawPage.length !== 2 || rawPage[1] !== 0) return unavailable
    const delegates = addresses(rawPage[0], 20)
    if (!delegates.length) return { ...base, delegates: [] }
    const tokenReads = await client.multicall({ allowFailure: true, batchSize: 0, blockNumber, contracts: delegates.map((delegate) => ({
      address: SAFE_BSC.allowanceModule, abi: allowanceModuleAbi, functionName: 'getTokens', args: [safe, delegate],
    })) })
    if (expired) return unavailable
    const tokenLists = valuesOf(tokenReads, delegates.length).map((value) => {
      // Native BNB uses the zero address, unlike delegates and owners.
      if (!Array.isArray(value) || value.length > 10 || value.some((token) => typeof token !== 'string' || !isAddress(token, { strict: false }))) throw new Error('Invalid token list')
      const tokens = (value as Address[]).map((token) => getAddress(token.toLowerCase()))
      if (new Set(tokens).size !== tokens.length) throw new Error('Duplicate token')
      return tokens
    })
    const pairs = delegates.flatMap((delegate, i) => tokenLists[i].map((token) => ({ delegate, token })))
    const unknownTokens = [...new Set(pairs.map(({ token }) => token).filter((token) => tokenSymbol(token).startsWith('0x')))]
    const reads = pairs.length ? await client.multicall({ allowFailure: true, batchSize: 0, blockNumber, contracts: [
      ...pairs.map(({ delegate, token }) => ({ address: SAFE_BSC.allowanceModule, abi: allowanceModuleAbi, functionName: 'getTokenAllowance', args: [safe, delegate, token] })),
      ...unknownTokens.map((token) => ({ address: token, abi: erc20Abi, functionName: 'decimals' })),
    ] }) : []
    if (expired) return unavailable
    const results = valuesOf(reads, pairs.length + unknownTokens.length)
    const decimalsByToken = new Map<Address, number>()
    unknownTokens.forEach((token, i) => {
      const decimals = results[pairs.length + i]
      if (typeof decimals !== 'number' || !Number.isInteger(decimals) || decimals < 0 || decimals > 255) throw new Error('Invalid token decimals')
      decimalsByToken.set(token, decimals)
    })
    let index = 0
    return { ...base, delegates: delegates.map((delegate, i) => ({ delegate, isAgentWallet: delegate.toLowerCase() === agentWallet.toLowerCase(), limits: tokenLists[i].map((tokenAddress) => {
      const raw = results[index++]
      if (!Array.isArray(raw) || raw.length !== 5 || raw.some((n) => typeof n !== 'bigint' || n < 0n)) throw new Error('Invalid allowance')
      const [amount, spent, reset, lastReset, nonce] = raw as bigint[]
      if (amount >= 2n ** 96n || spent >= 2n ** 96n || reset > 65_535n || lastReset > 2n ** 32n - 1n || nonce > 65_535n) throw new Error('Invalid allowance range')
      const token = tokenSymbol(tokenAddress)
      const decimals = decimalsByToken.get(tokenAddress) ?? 18
      const display = (n: bigint) => token === 'BNB' || token === 'USDT' || token === 'USDC' ? formatTreasuryBalance(n, token) : formatUnits(n, decimals)
      // Lowering or pausing an allowance keeps spent; remaining spending power cannot be negative.
      const left = amount > spent ? amount - spent : 0n
      // v0.1.0 has a wrapping uint16 nonce; transfers is not a lifetime total.
      return { token, tokenAddress, decimals, amount: display(amount), amountExact: formatUnits(amount, decimals), spent: display(spent), spentExact: formatUnits(spent, decimals), left: display(left), leftExact: formatUnits(left, decimals), resetMinutes: Number(reset), nextResetAt: reset === 0n ? null : Number((lastReset + reset) * 60n), transfers: Number(nonce) - 1, paused: amount === 0n }
    }) })) }
  }
  try {
    return await Promise.race([read(), new Promise<EnforcedResult>((resolve) => { timer = setTimeout(() => { expired = true; resolve(unavailable) }, 5000) })])
  } catch {
    return unavailable
  } finally {
    clearTimeout(timer)
  }
}

/** One deadline and a bounded minute cache; an undeployed treasury costs one RPC round trip. */
export function readEnforced(owner: string, agentId: bigint, agentWallet: string, client: EnforcedClient = bscClient): Promise<EnforcedResult> {
  let safe: Address
  try { safe = treasuryAddress(nonzeroAddress(owner, 'The owner'), agentId) } catch { return Promise.resolve({ status: 'unavailable', safe: NATIVE }) }
  const key = `${safe}:${agentWallet.toLowerCase()}`
  let cache = caches.get(client)
  if (!cache) { cache = new Map(); caches.set(client, cache) }
  const existing = cache.get(key)
  if (existing && existing.until > Date.now()) return existing.pending
  cache.delete(key)
  if (cache.size >= 256) cache.delete(cache.keys().next().value!)
  const pending = readEnforcedAt(safe, agentWallet, client)
  cache.set(key, { until: Date.now() + 60_000, pending })
  return pending
}
