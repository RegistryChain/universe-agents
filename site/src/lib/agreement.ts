import { hashTypedData, isAddress, zeroAddress, type Address, type Hex } from 'viem'

import { identityAbi } from './bsc/abi'
import { IDENTITY } from './bsc/config'

export const MAX_AGREEMENT_BYTES = 20 * 1024

export type WorkOrder = {
  version: 1
  chainId: 56
  agentId: string
  provider: Address
  client: Address
  scope: string
  price: { amount: string; token: 'BNB' | 'USDT' | 'USDC' }
  deadline: string
  createdAt: string
}

export type WorkOrderFile = { order: WorkOrder; clientSignature?: Hex; providerSignature?: Hex }
export type OrderField = keyof WorkOrder | 'amount' | 'token' | 'file'
export type OrderErrors = Partial<Record<OrderField, string>>

export class AgreementError extends Error {
  constructor(public readonly fields: OrderErrors) {
    super(Object.values(fields)[0] ?? 'The work order is not valid.')
    this.name = 'AgreementError'
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
}

function exactKeys(value: Record<string, unknown>, required: string[], optional: string[] = []): boolean {
  return required.every((key) => Object.hasOwn(value, key)) && Object.keys(value).every((key) => required.includes(key) || optional.includes(key))
}

export function validAgentId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{1,78}$/.test(value) && BigInt(value) < 2n ** 256n
}

function realDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Never coerce or silently trim signed content. Every displayed field is part of the signature. */
export function validateOrder(value: unknown): WorkOrder {
  if (!object(value) || !exactKeys(value, ['version', 'chainId', 'agentId', 'provider', 'client', 'scope', 'price', 'deadline', 'createdAt'])) {
    throw new AgreementError({ file: 'The work order must contain exactly the supported fields.' })
  }
  const errors: OrderErrors = {}
  if (value.version !== 1) errors.version = 'Only work order version 1 is supported.'
  if (value.chainId !== 56) errors.chainId = 'The work order must use BNB Chain (56).'
  if (!validAgentId(value.agentId)) errors.agentId = 'Enter an agent number using digits only, within the registry limit.'
  for (const field of ['provider', 'client'] as const) {
    if (typeof value[field] !== 'string' || !isAddress(value[field]) || value[field].toLowerCase() === zeroAddress) {
      errors[field] = `The ${field} must be a valid, nonzero wallet address.`
    }
  }
  if (typeof value.scope !== 'string' || Array.from(value.scope).length < 20 || Array.from(value.scope).length > 2000 || value.scope.trim().length < 20) {
    errors.scope = 'Describe the work in 20 to 2,000 characters.'
  } else if (/[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u.test(value.scope)) {
    errors.scope = 'Use visible text in one paragraph, without line breaks, control or invisible characters.'
  }
  if (!object(value.price) || !exactKeys(value.price, ['amount', 'token'])) {
    errors.price = 'The price must contain only an amount and a token.'
  } else {
    if (typeof value.price.amount !== 'string' || !/^(?:0|[1-9]\d{0,17})(?:\.\d{1,18})?$/.test(value.price.amount) || !/[1-9]/.test(value.price.amount)) {
      errors.amount = 'Enter a positive decimal: up to 18 digits before and 18 after the decimal point.'
    }
    if (!['BNB', 'USDT', 'USDC'].includes(value.price.token as string)) errors.token = 'Choose BNB, USDT or USDC.'
  }
  if (typeof value.createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.createdAt) || !realDate(value.createdAt.slice(0, 10)) || !Number.isFinite(Date.parse(value.createdAt)) || new Date(value.createdAt).toISOString() !== value.createdAt) {
    errors.createdAt = 'The creation time must be a real UTC ISO timestamp, including milliseconds.'
  }
  if (typeof value.deadline !== 'string' || !realDate(value.deadline)) {
    errors.deadline = 'Choose a real deadline date.'
  } else if (!errors.createdAt && value.deadline < (value.createdAt as string).slice(0, 10)) {
    errors.deadline = 'The deadline cannot be before the creation date (UTC).'
  }
  if (Object.keys(errors).length) throw new AgreementError(errors)
  return value as WorkOrder
}

/** Read untrusted JSON text, capped by UTF-8 byte size before parsing. */
export function parseOrderFile(text: string): WorkOrderFile {
  if (typeof text !== 'string' || text.length > MAX_AGREEMENT_BYTES || new TextEncoder().encode(text).byteLength > MAX_AGREEMENT_BYTES) {
    throw new AgreementError({ file: 'Choose a work order JSON file no larger than 20 KB.' })
  }
  let value: unknown
  try { value = JSON.parse(text) } catch { throw new AgreementError({ file: 'The file is not valid JSON.' }) }
  if (!object(value) || !exactKeys(value, ['order'], ['clientSignature', 'providerSignature'])) {
    throw new AgreementError({ file: 'The file must contain an order and only the two optional signatures.' })
  }
  const order = validateOrder(value.order)
  for (const key of ['clientSignature', 'providerSignature'] as const) {
    // Smart-account signatures are not restricted to the 65-byte EOA format.
    if (Object.hasOwn(value, key) && (typeof value[key] !== 'string' || !/^0x(?:[0-9a-fA-F]{2})+$/.test(value[key] as string))) {
      throw new AgreementError({ file: `The ${key === 'clientSignature' ? 'client' : 'provider'} signature must be nonempty hexadecimal bytes.` })
    }
  }
  return { order, ...(value.clientSignature ? { clientSignature: value.clientSignature as Hex } : {}), ...(value.providerSignature ? { providerSignature: value.providerSignature as Hex } : {}) }
}

export function orderTypedData(order: WorkOrder) {
  validateOrder(order)
  return {
    domain: { name: 'Open Agent work order', version: '1', chainId: 56 },
    types: {
      WorkOrder: [
        { name: 'version', type: 'uint8' }, { name: 'chainId', type: 'uint256' },
        { name: 'agentId', type: 'string' }, { name: 'provider', type: 'address' },
        { name: 'client', type: 'address' }, { name: 'scope', type: 'string' },
        { name: 'price', type: 'Price' }, { name: 'deadline', type: 'string' },
        { name: 'createdAt', type: 'string' },
      ],
      Price: [{ name: 'amount', type: 'string' }, { name: 'token', type: 'string' }],
    },
    primaryType: 'WorkOrder',
    message: { ...order, chainId: BigInt(order.chainId) },
  } as const
}

export const orderHash = (order: WorkOrder): Hex => hashTypedData(orderTypedData(order))
export const orderFilename = (order: WorkOrder): string => `work-order-${order.agentId}-${orderHash(order).slice(2, 10)}.json`

type ControlRead = { address: Address; abi: typeof identityAbi; functionName: 'ownerOf' | 'getAgentWallet'; args: readonly [bigint] }
export type AgreementDeps = {
  client: {
    readContract(args: ControlRead): Promise<Address>
    verifyTypedData(args: ReturnType<typeof orderTypedData> & { address: Address; signature: Hex }): Promise<boolean>
  }
}

/** Same ERC-8004 reads as profile.ts, without importing its server-only metadata fetcher. */
export async function readAgentControl(agentId: string, deps: Pick<AgreementDeps, 'client'>) {
  if (!validAgentId(agentId)) throw new AgreementError({ agentId: 'Enter a valid agent number using digits only.' })
  const read = async (functionName: ControlRead['functionName']) => {
    try {
      const address = await deps.client.readContract({ address: IDENTITY, abi: identityAbi, functionName, args: [BigInt(agentId)] })
      return isAddress(address) ? address : null
    } catch { return null }
  }
  const [owner, agentWallet] = await Promise.all([read('ownerOf'), read('getAgentWallet')])
  return { owner, agentWallet }
}

export type SignatureStatus = 'valid' | 'invalid' | 'missing' | 'unavailable'
export type OrderVerification = {
  clientSignature: SignatureStatus
  providerSignature: SignatureStatus
  providerControlsAgent: boolean | null
  reasons: string[]
}

export async function verifyOrder(file: WorkOrderFile, deps: AgreementDeps): Promise<OrderVerification> {
  // Revalidate even when callers bypass the file picker. Also enforce the shared file limit.
  const checked = parseOrderFile(JSON.stringify(file))
  const typed = orderTypedData(checked.order)
  const checkSignature = async (address: Address, signature?: Hex): Promise<SignatureStatus> => {
    if (!signature) return 'missing'
    try { return await deps.client.verifyTypedData({ ...typed, address, signature }) ? 'valid' : 'invalid' }
    catch { return 'unavailable' }
  }
  const [clientSignature, providerSignature, control] = await Promise.all([
    checkSignature(checked.order.client, checked.clientSignature),
    checkSignature(checked.order.provider, checked.providerSignature),
    readAgentControl(checked.order.agentId, deps),
  ])
  const provider = checked.order.provider.toLowerCase()
  const matches = [control.owner, control.agentWallet].some((address) => address && address !== zeroAddress && address.toLowerCase() === provider)
  const providerControlsAgent = matches ? true : control.owner !== null && control.agentWallet !== null ? false : null
  const reasons = ([['Client', clientSignature], ['Provider', providerSignature]] as const).map(([party, status]) => ({
    valid: `${party} signature is valid for the wallet named in this order.`,
    invalid: `${party} signature is not valid for this order and its named wallet.`,
    missing: `${party} signature is missing.`,
    unavailable: `${party} signature could not be checked. The network or wallet verification call failed; try again.`,
  })[status])
  reasons.push(providerControlsAgent === true
    ? 'The provider is currently the agent owner or registered agent wallet.'
    : providerControlsAgent === false
      ? 'The provider does not currently control this agent as its owner or registered wallet.'
      : 'Current agent control could not be checked. Check the agent number and try again.')
  return { clientSignature, providerSignature, providerControlsAgent, reasons }
}
