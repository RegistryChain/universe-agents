import { bsc } from 'viem/chains'
import { decodeEventLog, isAddress, isAddressEqual, type Address, type Log } from 'viem'

/**
 * Register an ERC-8004 agent: the registration file goes on chain as a `data:` URI (no host to run), minted with
 * `register(agentURI)` on the Identity Registry from the creator's wallet.
 */

/** ERC-8004 Identity Registry: the same address on BNB Chain and Ethereum. */
export const IDENTITY_REGISTRY: Address = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432'

export const identityRegistryAbi = [
  {
    type: 'function',
    name: 'register',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'agentURI', type: 'string' }],
    outputs: [{ name: 'agentId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'setAgentURI',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'agentId', type: 'uint256' },
      { name: 'newURI', type: 'string' },
    ],
    outputs: [],
  },
  {
    type: 'event',
    name: 'Registered',
    inputs: [
      { name: 'agentId', type: 'uint256', indexed: true },
      { name: 'agentURI', type: 'string', indexed: false },
      { name: 'owner', type: 'address', indexed: true },
    ],
  },
] as const

export const TRUSTS = [
  { type: 'reputation', label: 'Reputation', hint: 'Clients leave feedback in the Reputation Registry.' },
  { type: 'crypto-economic', label: 'Crypto-economic', hint: 'Stake-secured re-execution or validation.' },
  { type: 'tee-attestation', label: 'TEE attestation', hint: 'Runs in a trusted execution environment.' },
] as const

export type Trust = (typeof TRUSTS)[number]['type']

export type AgentService = {
  type: 'MCP' | 'A2A' | 'custom'
  name: string
  endpoint: string
  capabilities: string
}

export const CAPACITIES = ['owner', 'director', 'operator', 'signer', 'beneficiary'] as const
export type Person = { name?: string; wallet: string; capacity: (typeof CAPACITIES)[number] }
export type CharterDraft = { intent: string; people: Person[]; swarm: string; contact: string; limits?: string }
export type Charter = { version: 1; intent: string; people: Person[]; swarm: string[]; contact: string; limits?: string }
export const emptyCharter: CharterDraft = { intent: '', people: [], swarm: '', contact: '', limits: '' }
/** One public line, without controls, bidi overrides or invisible characters. */
export const charterLimits = (value: unknown): string => typeof value === 'string'
  ? value.replace(/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu, '').trim().slice(0, 200)
  : ''
export const isPublicEmail = (value: string) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value)
export const swarmIds = (value: string) => value.split(/[,\s]+/).filter(Boolean)

export function charterError(charter?: CharterDraft): string | null {
  if (!charter) return null
  const intent = charter.intent.trim()
  if (intent && (intent.length < 20 || intent.length > 500)) return 'Intent must be 20 to 500 characters when given.'
  if (charter.people.length > 8) return 'Add at most 8 people.'
  const seen = new Set<string>()
  for (const person of charter.people) {
    if (!isAddress(person.wallet.trim(), { strict: false })) return 'Each person needs a valid 0x wallet address.'
    if (!CAPACITIES.includes(person.capacity)) return 'Choose a capacity for each person.'
    const wallet = person.wallet.trim().toLowerCase()
    if (seen.has(wallet)) return 'Each person needs a different wallet; duplicate wallets are not allowed.'
    seen.add(wallet)
  }
  const swarm = swarmIds(charter.swarm)
  if (swarm.length > 12) return 'Add at most 12 swarm agent IDs.'
  if (swarm.some((id) => !/^\d+$/.test(id))) return 'Swarm agent IDs must contain digits only.'
  if (charter.contact.trim() && !isPublicEmail(charter.contact.trim())) return 'Public contact must be an email address.'
  return null
}

export function charterFile(draft?: CharterDraft): Charter | undefined {
  if (!draft) return undefined
  const intent = draft.intent.trim()
  const contact = draft.contact.trim()
  const swarm = swarmIds(draft.swarm)
  const limits = charterLimits(draft.limits)
  if (!intent && !contact && !limits && !swarm.length && !draft.people.length) return undefined
  return {
    version: 1,
    intent,
    people: draft.people.map((p) => ({ ...(p.name?.trim() ? { name: p.name.trim() } : {}), wallet: p.wallet.trim(), capacity: p.capacity })),
    swarm,
    contact,
    ...(limits ? { limits } : {}),
  }
}

/** Basics, Services, Capabilities, Profile, Charter, Review. */
export type AgentForm = {
  charter?: CharterDraft
  services?: AgentService[]
  name: string
  description: string
  image: string
  mcp: string
  /** Comma-separated. */
  mcpTools: string
  a2a: string
  /** Comma-separated. */
  a2aSkills: string
  trusts: Trust[]
  x402: boolean
  website: string
  email: string
  /** Handle, with or without @. */
  x: string
  /** User or organisation. */
  github: string
}

export const emptyForm: AgentForm = {
  name: '',
  description: '',
  image: '',
  mcp: '',
  mcpTools: '',
  a2a: '',
  a2aSkills: '',
  trusts: [],
  x402: false,
  website: '',
  email: '',
  x: '',
  github: '',
}

const REGISTRATION_TYPE = 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1'

export const isHttps = (value: string) => {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return url.protocol === 'https:' && !url.username && !url.password
}

const list = (value: string) =>
  value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)

export function serviceError(service: AgentService): string | null {
  if (!['MCP', 'A2A', 'custom'].includes(service.type)) return 'Choose a service type.'
  if (service.type === 'custom' && (!service.name.trim() || service.name.trim().length > 40))
    return 'Give the custom service a name (up to 40 characters).'
  if (!isHttps(service.endpoint.trim())) return 'Service endpoint must be an https:// address.'
  return null
}

export function stepError(form: AgentForm, step: number): string | null {
  if (step === 0) {
    if (!label(form.name)) return 'Give the agent a name with at least one letter or digit.'
    if (form.name.trim().length > 80) return 'Keep the name under 80 characters.'
    if (form.description.length > 2000) return 'Keep the description under 2,000 characters.'
    if (form.image.trim() && !isHttps(form.image.trim())) return 'Image must be an https:// address.'
  }
  if (step === 1) {
    for (const [field, value] of [
      ['MCP endpoint', form.mcp],
      ['A2A endpoint', form.a2a],
    ] as const) {
      if (value.trim() && !isHttps(value.trim())) return `${field} must be an https:// address.`
    }
    if ((form.services?.length ?? 0) > 12) return 'Add at most 12 services.'
    for (const service of form.services ?? []) {
      const problem = serviceError(service)
      if (problem) return problem
    }
  }
  if (step === 3) {
    if (form.website.trim() && !isHttps(form.website.trim())) return 'Website must be an https:// address.'
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return 'Email is not an email address.'
    if (form.x.trim() && !/^@?[A-Za-z0-9_]{1,15}$/.test(form.x.trim())) return 'X handle can hold letters, digits and _ only.'
    if (form.github.trim() && !/^[A-Za-z0-9-]{1,39}$/.test(form.github.trim())) return 'GitHub name can hold letters, digits and - only.'
  }
  if (step === 4) return charterError(form.charter)
  return null
}

/** The same checks gate each step and the final transaction. */
export function formError(form: AgentForm): string | null {
  for (let step = 0; step < 5; step++) {
    const problem = stepError(form, step)
    if (problem) return problem
  }
  return null
}

type Service = { name: string; endpoint: string; mcpTools?: string[]; a2aSkills?: string[] }

/**
 * The EIP-8004 registration file: profile links, then endpoints; empty fields left out.
 */
export function registrationFile(form: AgentForm) {
  const t = (v: string) => v.trim()
  const services: Service[] = []
  if (t(form.website)) services.push({ name: 'web', endpoint: t(form.website) })
  if (t(form.email)) services.push({ name: 'email', endpoint: t(form.email) })
  if (t(form.x)) services.push({ name: 'twitter', endpoint: `https://x.com/${t(form.x).replace(/^@/, '')}` })
  if (t(form.github)) services.push({ name: 'github', endpoint: `https://github.com/${t(form.github)}` })
  if (t(form.mcp)) {
    const tools = list(form.mcpTools)
    services.push({ name: 'MCP', endpoint: t(form.mcp), ...(tools.length ? { mcpTools: tools } : {}) })
  }
  if (t(form.a2a)) {
    const skills = list(form.a2aSkills)
    services.push({ name: 'A2A', endpoint: t(form.a2a), ...(skills.length ? { a2aSkills: skills } : {}) })
  }
  for (const service of form.services ?? []) {
    const capabilities = list(service.capabilities)
    services.push({
      name: service.type === 'custom' ? t(service.name) : service.type,
      endpoint: t(service.endpoint),
      ...(service.type === 'MCP' && capabilities.length ? { mcpTools: capabilities } : {}),
      ...(service.type === 'A2A' && capabilities.length ? { a2aSkills: capabilities } : {}),
    })
  }
  const charter = charterFile(form.charter)
  return {
    type: REGISTRATION_TYPE,
    name: t(form.name),
    description: t(form.description),
    image: t(form.image),
    services,
    registrations: [],
    supportedTrust: TRUSTS.map((x) => x.type).filter((x) => form.trusts.includes(x)),
    active: true,
    x402Support: form.x402,
    ...(charter ? { openagent: charter } : {}),
  }
}

/** The file as the agent URI: `data:application/json;base64,…` of its UTF-8 JSON. */
export function agentUri(file: object): string {
  const bytes = new TextEncoder().encode(JSON.stringify(file))
  let binary = ''
  for (const b of bytes) {
    binary += String.fromCharCode(b)
  }
  return `data:application/json;base64,${btoa(binary)}`
}

/** The agent index's label rule (8004-sync `normalizeLabel`), so the name shown matches the one it gives. */
export function label(name: string): string {
  return name
    .replace(/[()#"',.&/]/g, '')
    .replace(/ /g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/[^A-Za-z0-9-]/g, '')
    .toLowerCase()
    .replace(/^-+|-+$/g, '')
}

/** agentId of the creator's mint from the receipt's `Registered` event; throws when there is none. */
export function mintedAgentId(logs: readonly Log[], owner: string): bigint {
  for (const log of logs) {
    if (!isAddressEqual(log.address, IDENTITY_REGISTRY)) {
      continue
    }
    try {
      const event = decodeEventLog({ abi: identityRegistryAbi, data: log.data, topics: log.topics })
      if (event.eventName === 'Registered' && isAddressEqual(event.args.owner, owner as Address)) {
        return event.args.agentId
      }
    } catch {
      // another event of the registry
    }
  }
  throw new Error('The transaction went through but carries no new agent. Check it on BscScan.')
}

/** Wallet providers may wrap the EIP-1193 error in a viem cause. */
export async function ensureBscChain(wallet: {
  getChainId(): Promise<number>
  switchChain(args: { id: number }): Promise<unknown>
  addChain(args: { chain: typeof bsc }): Promise<unknown>
}) {
  if ((await wallet.getChainId()) === bsc.id) return
  try {
    await wallet.switchChain({ id: bsc.id })
  } catch (error) {
    let cause: unknown = error
    const seen = new Set<unknown>()
    while (cause && typeof cause === 'object' && !seen.has(cause)) {
      seen.add(cause)
      if ('code' in cause && cause.code === 4902) break
      cause = 'cause' in cause ? cause.cause : null
    }
    if (!cause || typeof cause !== 'object' || !('code' in cause) || cause.code !== 4902) throw error
    await wallet.addChain({ chain: bsc })
    if ((await wallet.getChainId()) !== bsc.id) await wallet.switchChain({ id: bsc.id })
  }
  if ((await wallet.getChainId()) !== bsc.id) throw new Error('Your wallet stayed on another network. Switch it to BNB Chain and try again.')
}
