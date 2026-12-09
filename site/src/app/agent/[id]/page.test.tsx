import { Children, isValidElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Inbox } from '@/components/agent/Inbox'
import AgentPage from './page'

const mocks = vi.hoisted(() => ({ names: vi.fn(), check: vi.fn(), resolve: vi.fn(), record: vi.fn() }))
vi.mock('@/lib/directory/names', () => ({ namesOf: mocks.names }))
vi.mock('@/lib/bsc/check', () => ({ check: mocks.check }))
vi.mock('@/lib/inboxStore', () => ({ resolveRecipient: mocks.resolve }))
vi.mock('@/lib/directory/results', () => ({ getAgentRecord: mocks.record }))
vi.mock('@/lib/directory/chain', () => ({ getAgentOnChain: vi.fn() }))
vi.mock('@/lib/bsc/config', () => ({ CONTRACT: undefined, IDENTITY: '0x8004', serverDeps: () => ({}) }))
vi.mock('@/lib/bsc/kyc', () => ({ kycHolders: async () => new Set(), humanVerified: async () => new Set() }))
vi.mock('@/lib/bsc/safe', () => ({ readEnforced: async () => ({ status: 'none', safe: '0x1111111111111111111111111111111111111111' }) }))
vi.mock('@/lib/bsc/treasury', () => ({ readTreasury: async () => ({ status: 'no-wallet' }), treasuryWallet: () => null }))
vi.mock('@/components/agent/Inbox', () => ({ Inbox: () => null }))
vi.mock('@/components/agent/Treasury', () => ({ Treasury: () => null, TreasuryLoading: () => null }))
vi.mock('./LinkOnline', () => ({ LinkOnline: () => null }))
vi.mock('@/wallet', () => ({ useWallet: () => ({}) }))

const owner = '0x1111111111111111111111111111111111111111'
const wallet = '0x2222222222222222222222222222222222222222'
const trust = { address: owner, holdsAgentId: true, claimed: true, handle: 'ada', agentLinked: true, agentStillControlled: true, agentId: '42' }
function inboxProps(node: ReactNode): { alias?: string; email?: string } | undefined {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ children?: ReactNode; alias?: string; email?: string }>(child)) continue
    if (child.type === Inbox) return child.props
    const found = inboxProps(child.props.children)
    if (found) return found
  }
}
const mailbox = async () => inboxProps(await AgentPage({ params: Promise.resolve({ id: '42' }) }))!
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('RESEND_WEBHOOK_SECRET', 'test-key')
  mocks.record.mockResolvedValue({ erc8004__agentId: '42', owner, erc8004__agentWallet: wallet })
  mocks.names.mockResolvedValue({ [owner]: { handle: 'ada' } })
  mocks.check.mockResolvedValue(trust)
  mocks.resolve.mockResolvedValue('42')
})
afterEach(() => vi.unstubAllEnvs())

describe('agent mailbox alias', () => {
  it('reuses the owner trust read for a claimed, controlled link to this agent', async () => {
    expect(await mailbox()).toMatchObject({ alias: 'ada@openagent.ing', email: '42@openagent.ing' })
    expect(mocks.resolve).not.toHaveBeenCalled()
  })
  it.each([
    { holdsAgentId: false }, { claimed: false }, { agentLinked: false }, { agentStillControlled: false },
    { agentId: '43' }, { agentId: '1000000000000' }, { handle: 'someoneelse' }, { address: wallet },
  ])('hides owner aliases that fail the delivery facts: %o', async (facts) => {
    mocks.check.mockResolvedValue({ ...trust, ...facts })
    expect((await mailbox())?.alias).toBeUndefined()
    expect(mocks.resolve).not.toHaveBeenCalled()
  })
  it('hides aliases when names or the owner check are unavailable', async () => {
    mocks.names.mockResolvedValue({ [owner]: { handle: null } })
    expect((await mailbox())?.alias).toBeUndefined()
    mocks.names.mockResolvedValue({ [owner]: { handle: 'ada' } })
    mocks.check.mockRejectedValue(new Error('RPC unavailable'))
    expect((await mailbox())?.alias).toBeUndefined()
    expect(mocks.resolve).not.toHaveBeenCalled()
  })
  it('honors numeric delivery priority even when a claimed name links here', async () => {
    mocks.names.mockResolvedValue({ [owner]: { handle: '43' } })
    mocks.check.mockResolvedValue({ ...trust, handle: '43' })
    expect((await mailbox())?.alias).toBeUndefined()
    mocks.names.mockResolvedValue({ [owner]: { handle: '00042' } })
    mocks.check.mockResolvedValue({ ...trust, handle: '00042' })
    expect((await mailbox())?.alias).toBe('00042@openagent.ing')
  })
  it('checks an agent-wallet name once with the same resolver as the webhook', async () => {
    mocks.names.mockResolvedValue({ [wallet]: { handle: 'robot' } })
    expect((await mailbox())?.alias).toBe('robot@openagent.ing')
    expect(mocks.resolve).toHaveBeenCalledExactlyOnceWith('robot@openagent.ing')
  })
  it.each(['43', null])('hides an agent-wallet alias that delivers to %s', async (recipient) => {
    mocks.names.mockResolvedValue({ [wallet]: { handle: 'robot' } })
    mocks.resolve.mockResolvedValue(recipient)
    expect((await mailbox())?.alias).toBeUndefined()
  })
  it('keeps the page available when the alias resolver fails', async () => {
    mocks.names.mockResolvedValue({ [wallet]: { handle: 'robot' } })
    mocks.resolve.mockRejectedValue(new Error('RPC unavailable'))
    expect((await mailbox())?.alias).toBeUndefined()
  })
  it('starts the agent-wallet resolution without waiting for the owner check', async () => {
    let finish!: (value: typeof trust) => void
    mocks.check.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    mocks.names.mockResolvedValue({ [wallet]: { handle: 'robot' } })
    const page = mailbox()
    await vi.waitFor(() => expect(mocks.resolve).toHaveBeenCalledOnce())
    finish(trust)
    expect((await page)?.alias).toBe('robot@openagent.ing')
  })
  it('does not look up or show an alias when email is disabled', async () => {
    vi.stubEnv('RESEND_WEBHOOK_SECRET', '')
    mocks.names.mockResolvedValue({ [wallet]: { handle: 'robot' } })
    expect(await mailbox()).toMatchObject({ alias: undefined, email: undefined })
    expect(mocks.resolve).not.toHaveBeenCalled()
  })
})
