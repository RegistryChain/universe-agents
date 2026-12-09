import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentEmailAlias } from './agentEmailAlias'

const mocks = vi.hoisted(() => ({ names: vi.fn(), check: vi.fn(), resolve: vi.fn() }))
vi.mock('@/lib/directory/names', () => ({ namesOf: mocks.names }))
vi.mock('@/lib/bsc/check', () => ({ check: mocks.check }))
vi.mock('@/lib/bsc/config', () => ({ serverDeps: () => ({}) }))
vi.mock('@/lib/inboxStore', () => ({ resolveRecipient: mocks.resolve }))
const owner = '0x1111111111111111111111111111111111111111'
const agentWallet = '0x2222222222222222222222222222222222222222'
const agent = { owner, agentWallet, agentId: '42' }
const trust = { address: owner, holdsAgentId: true, claimed: true, handle: 'ada', agentLinked: true, agentStillControlled: true, agentId: '42' }
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('RESEND_WEBHOOK_SECRET', 'test-key')
  mocks.names.mockResolvedValue({ [owner]: { handle: 'ada' } })
  mocks.check.mockResolvedValue(trust)
  mocks.resolve.mockResolvedValue('42')
})
afterEach(() => vi.unstubAllEnvs())

describe('shared server email alias', () => {
  it('reads the names and owner delivery facts for console callers', async () => {
    expect(await agentEmailAlias(agent)).toBe('ada@openagent.ing')
    expect(mocks.names).toHaveBeenCalledExactlyOnceWith([owner, agentWallet])
    expect(mocks.check).toHaveBeenCalledExactlyOnceWith({ address: owner }, {})
    expect(mocks.resolve).not.toHaveBeenCalled()
  })
  it.each([{ holdsAgentId: false }, { claimed: false }, { agentLinked: false }, { agentStillControlled: false }, { agentId: '43' }, { agentId: null }, { address: agentWallet }, { handle: 'other' }])('rejects owner names that cannot deliver here: %o', async (change) => {
    mocks.check.mockResolvedValue({ ...trust, ...change })
    expect(await agentEmailAlias(agent)).toBeUndefined()
  })
  it('preserves numeric recipient priority and lowercase handles', async () => {
    for (const [handle, expected] of [['43', undefined], ['00042', '00042@openagent.ing'], ['ADA', 'ada@openagent.ing']]) {
      mocks.names.mockResolvedValue({ [owner]: { handle } })
      mocks.check.mockResolvedValue({ ...trust, handle })
      expect(await agentEmailAlias(agent)).toBe(expected)
    }
  })
  it('resolves a registered-wallet name independently of the owner read', async () => {
    mocks.names.mockResolvedValue({ [agentWallet]: { handle: 'robot' } })
    mocks.check.mockReturnValue(new Promise(() => {}))
    expect(await agentEmailAlias(agent)).toBe('robot@openagent.ing')
    expect(mocks.resolve).toHaveBeenCalledExactlyOnceWith('robot@openagent.ing')
  })
  it.each(['43', null])('hides a registered-wallet name whose recipient is %s', async (recipient) => {
    mocks.names.mockResolvedValue({ [agentWallet]: { handle: 'robot' } })
    mocks.resolve.mockResolvedValue(recipient)
    expect(await agentEmailAlias(agent)).toBeUndefined()
  })
  it('omits aliases when reads fail or a handle is invalid', async () => {
    mocks.names.mockRejectedValueOnce(new Error('Unavailable'))
    expect(await agentEmailAlias(agent)).toBeUndefined()
    mocks.check.mockRejectedValueOnce(new Error('Unavailable'))
    expect(await agentEmailAlias(agent)).toBeUndefined()
    mocks.names.mockResolvedValue({ [owner]: { handle: 'not-a-handle' } })
    expect(await agentEmailAlias(agent)).toBeUndefined()
    mocks.names.mockResolvedValue({ [agentWallet]: { handle: 'robot' } })
    mocks.resolve.mockRejectedValue(new Error('Unavailable'))
    expect(await agentEmailAlias(agent)).toBeUndefined()
  })
  it('skips all reads when email is disabled', async () => {
    vi.stubEnv('RESEND_WEBHOOK_SECRET', '')
    expect(await agentEmailAlias(agent)).toBeUndefined()
    expect(mocks.names).not.toHaveBeenCalled()
    expect(mocks.check).not.toHaveBeenCalled()
    expect(mocks.resolve).not.toHaveBeenCalled()
  })
})
