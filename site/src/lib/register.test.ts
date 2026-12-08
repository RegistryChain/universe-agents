import { encodeAbiParameters, encodeEventTopics, type Log } from 'viem'
import { describe, expect, it, vi } from 'vitest'

import {
  agentUri,
  formError,
  IDENTITY_REGISTRY,
  identityRegistryAbi,
  mintedAgentId,
  registrationFile,
  emptyForm,
  ensureBscChain,
  stepError,
  type AgentForm,
} from './register'

const form: AgentForm = {
  ...emptyForm,
  name: 'Luna Trader',
  description: 'Trades for me',
  image: '',
  mcp: 'https://luna.example/mcp',
  a2a: '',
  website: '',
}

describe('formError', () => {
  it('accepts a named agent with https endpoints', () => {
    expect(formError(form)).toBeNull()
  })

  it('refuses a name with nothing usable and non-https endpoints', () => {
    expect(formError({ ...form, name: ' ..! ' })).toMatch(/name/)
    expect(formError({ ...form, a2a: 'http://luna.example' })).toMatch(/A2A/)
    expect(formError({ ...form, image: 'javascript:alert(1)' })).toMatch(/Image/)
  })
})

describe('registration file', () => {
  it('keeps the filled services only and round-trips through the data URI', () => {
    const file = registrationFile({ ...form, name: 'Lüna' })
    expect(file.services).toEqual([{ name: 'MCP', endpoint: 'https://luna.example/mcp' }])
    const uri = agentUri(file)
    expect(uri.startsWith('data:application/json;base64,')).toBe(true)
    const json = new TextDecoder().decode(Uint8Array.from(atob(uri.split(',')[1]!), (c) => c.charCodeAt(0)))
    expect(JSON.parse(json)).toEqual(file)
  })
})

describe('registration file from every step', () => {
  it('writes profile links first, then endpoints with their tools and skills, trusts and x402', () => {
    const file = registrationFile({
      ...form,
      mcpTools: 'quote, trade ,',
      a2a: 'https://luna.example/a2a',
      a2aSkills: 'research',
      website: 'https://luna.example',
      x: '@luna',
      github: 'luna-labs',
      trusts: ['tee-attestation', 'reputation'],
      x402: true,
    })
    expect(file.services).toEqual([
      { name: 'web', endpoint: 'https://luna.example' },
      { name: 'twitter', endpoint: 'https://x.com/luna' },
      { name: 'github', endpoint: 'https://github.com/luna-labs' },
      { name: 'MCP', endpoint: 'https://luna.example/mcp', mcpTools: ['quote', 'trade'] },
      { name: 'A2A', endpoint: 'https://luna.example/a2a', a2aSkills: ['research'] },
    ])
    expect(file.supportedTrusts).toEqual(['reputation', 'tee-attestation'])
    expect(file.x402support).toBe(true)
  })

  it('refuses a malformed email, X handle or GitHub name', () => {
    expect(formError({ ...form, email: 'luna' })).toMatch(/Email/)
    expect(formError({ ...form, x: 'https://x.com/luna' })).toMatch(/X handle/)
    expect(formError({ ...form, github: 'a/b' })).toMatch(/GitHub/)
  })
})

describe('mintedAgentId', () => {
  const owner = '0x1111111111111111111111111111111111111111'
  const log = (who: string, id: bigint) =>
    ({
      address: IDENTITY_REGISTRY,
      topics: encodeEventTopics({ abi: identityRegistryAbi, eventName: 'Registered', args: { agentId: id, owner: who as `0x${string}` } }),
      data: encodeAbiParameters([{ type: 'string' }], ['data:']),
    }) as unknown as Log

  it("reads the creator's agentId, skipping other mints in the receipt", () => {
    expect(mintedAgentId([log('0x2222222222222222222222222222222222222222', 1n), log(owner, 9n)], owner)).toBe(9n)
  })

  it('throws when the receipt has no mint for the creator', () => {
    expect(() => mintedAgentId([], owner)).toThrow(/no new agent/)
  })
})

describe('ENS link', () => {
  it('adds the ENS service and its registry entry once the name is known', () => {
    const file = registrationFile(form, { name: 'luna-trader-42.universe.eth', agentId: '42' })
    expect(file.services).toContainEqual({ name: 'ENS', endpoint: 'luna-trader-42.universe.eth' })
    expect(file.registrations).toEqual([{ agentId: 42, agentRegistry: `eip155:1:${IDENTITY_REGISTRY}` }])
    expect(registrationFile(form).services.some((s) => s.name === 'ENS')).toBe(false)
    expect(registrationFile(form).registrations).toEqual([])
  })
})

describe('BNB Chain wallet switching', () => {
  it('adds an unknown chain even through a wrapped 4902, then verifies the network', async () => {
    const wallet = {
      getChainId: vi.fn().mockResolvedValueOnce(1).mockResolvedValue(56),
      switchChain: vi.fn().mockRejectedValue({ cause: { code: 4902 } }),
      addChain: vi.fn().mockResolvedValue(undefined),
    }
    await ensureBscChain(wallet)
    expect(wallet.addChain).toHaveBeenCalledOnce()
    expect(wallet.getChainId).toHaveBeenCalledTimes(3)
  })
  it('does not add a chain after user rejection or proceed on another network', async () => {
    const wallet = { getChainId: vi.fn().mockResolvedValue(1), switchChain: vi.fn().mockRejectedValue({ code: 4001 }), addChain: vi.fn() }
    await expect(ensureBscChain(wallet)).rejects.toEqual({ code: 4001 })
    expect(wallet.addChain).not.toHaveBeenCalled()
    wallet.switchChain.mockResolvedValue(undefined)
    await expect(ensureBscChain(wallet)).rejects.toThrow(/another network/)
  })
})

describe('wizard steps and service rows', () => {
  it('validates the current step without blocking it on a later field', () => {
    const invalidProfile = { ...form, email: 'bad-email' }
    expect(stepError(invalidProfile, 0)).toBeNull()
    expect(stepError(invalidProfile, 3)).toMatch(/Email/)
    expect(stepError({ ...form, image: 'https://' }, 0)).toMatch(/Image/)
    expect(stepError({ ...form, services: [{ type: 'MCP', name: '', endpoint: '', capabilities: '' }] }, 1)).toMatch(/endpoint/)
  })
  it('keeps multiple endpoints and their capabilities in the existing file format', () => {
    const file = registrationFile({
      ...emptyForm,
      name: 'Test',
      services: [
        { type: 'MCP', name: '', endpoint: 'https://one.example/mcp', capabilities: 'quote, trade' },
        { type: 'MCP', name: '', endpoint: 'https://two.example/mcp', capabilities: '' },
        { type: 'A2A', name: '', endpoint: 'https://one.example/a2a', capabilities: 'research' },
        { type: 'custom', name: 'Support', endpoint: 'https://one.example/help', capabilities: '' },
      ],
    })
    expect(file.services).toEqual([
      { name: 'MCP', endpoint: 'https://one.example/mcp', mcpTools: ['quote', 'trade'] },
      { name: 'MCP', endpoint: 'https://two.example/mcp' },
      { name: 'A2A', endpoint: 'https://one.example/a2a', a2aSkills: ['research'] },
      { name: 'Support', endpoint: 'https://one.example/help' },
    ])
  })
})
