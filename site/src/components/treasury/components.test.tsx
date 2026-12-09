import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIMIT_TOKENS, type EnforcedResult } from '@/lib/bsc/safe'
import type { Spend } from '@/lib/bsc/safeActivity'
import { ActivityWindowLabel, SpendRows } from './Activity'
import { AgenticCall, TrustBox, type Snapshot } from './shared'
import { WalletAndLimits } from './WalletAndLimits'
import { Overview } from './Overview'
import { ConsoleShell } from '@/components/console/ConsoleShell'

const owner = '0x1111111111111111111111111111111111111111', delegate = '0x2222222222222222222222222222222222222222'
const props = { agentId: '341553', owner, agentWallet: '', name: 'Test Agent', composeEnabled: false, emailEnabled: false, image: '' }
const mock = vi.hoisted(() => ({ snapshot: null as Snapshot | null, address: null as string | null, tab: null as string | null }))
vi.mock('@/wallet', () => ({ useWallet: () => ({ address: mock.address, provider: null, connect: vi.fn(), error: null }) }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(mock.tab ? `tab=${mock.tab}` : '') }))
vi.mock('@/components/console/Mailbox', () => ({ Mailbox: () => <p>Mailbox test marker</p> }))
vi.mock('@/components/console/Connect', () => ({ Connect: () => <p>Connect test marker</p> }))
vi.mock('./shared', async (original) => ({ ...await original<typeof import('./shared')>(), useTreasury: () => ({ snapshot: mock.snapshot, safe: owner, error: '', setSnapshot: vi.fn(), refresh: vi.fn() }) }))
const ready: EnforcedResult = { status: 'ok', safe: owner, owners: [owner], threshold: 1, moduleEnabled: true, delegates: [{ delegate, isAgentWallet: true, limits: [{ token: 'USDT', tokenAddress: LIMIT_TOKENS.USDT, decimals: 18, amount: '50', amountExact: '50', spent: '30', spentExact: '30', left: '20', leftExact: '20', resetMinutes: 1440, nextResetAt: 86400, transfers: 1, paused: false }] }] }
beforeEach(() => { mock.address = owner; mock.tab = null; mock.snapshot = { state: ready, balances: { BNB: '1', USDT: '100', USDC: '0' }, predecessor: '0x0000000000000000000000000000000000000001', readAt: 1 } })
describe('treasury console rendering', () => {
  it('keeps the native BAW value in wei, with exact calldata', () => {
    const html = renderToStaticMarkup(<AgenticCall call={{ to: owner, value: 10000000000000000n, data: '0x' }} from={owner} />)
    expect(html).toContain('--value 10000000000000000 --inputData 0x')
    expect(html).toContain('Developer Mode')
  })
  it('states all trust limitations and an unchecked acknowledgement', () => {
    const html = renderToStaticMarkup(<TrustBox accepted={false} onAccept={() => {}} />)
    for (const phrase of ['ANY address', 'no expiry', 'not per rolling day', 'twice the amount', '2020', 'v1.0.0', 'holds no keys and no funds']) expect(html).toContain(phrase)
    expect(html).not.toContain('checked=""')
  })
  it.each(['', owner])('requires a separate spending key for registered value %s', (agentWallet) => {
    mock.snapshot!.state = { ...ready, delegates: [], moduleEnabled: false }
    const html = renderToStaticMarkup(<WalletAndLimits {...props} agentWallet={agentWallet} />)
    expect(html).toContain('Keep the treasury owner and the agent&#x27;s spending key apart.')
    expect(html).toContain('placeholder="0x…"')
    expect(html).toContain('value=""')
    expect(html).toContain('Who spends, and how much')
  })
  it('shows live caps and treasury details while disabling writes before acknowledgement', () => {
    const html = renderToStaticMarkup(<WalletAndLimits {...props} agentWallet={delegate} />)
    expect(html).toContain('30 of 50 USDT spent · 20 left')
    expect(html).toContain('Open in Safe{Wallet}')
    expect(html).toContain('Pause key'); expect(html).toContain('Revoke key'); expect(html).toContain('Withdraw to my wallet')
    expect(html).toContain('disabled=""')
    expect(html).toContain('value="150"')
  })
  it.each(['none', 'unavailable'] as const)('hides the Safe Wallet link when treasury state is %s', (status) => {
    mock.snapshot!.state = { status, safe: owner }
    expect(renderToStaticMarkup(<WalletAndLimits {...props} />)).not.toContain('Open in Safe{Wallet}')
  })
  it('offers treasury setup from the empty overview status', () => {
    mock.snapshot!.state = { status: 'none', safe: owner }
    const html = renderToStaticMarkup(<Overview {...props} />)
    expect(html).toContain('No treasury yet.')
    expect(html).toContain('href="/console/341553?tab=wallet">Set up a treasury with spending limits</a>')
  })
  it('directs multiple owners to Safe Wallet and links the four overview cards', () => {
    mock.snapshot!.state = { ...ready, owners: [owner, delegate], threshold: 2 }
    expect(renderToStaticMarkup(<WalletAndLimits {...props} />)).toContain('This treasury needs 2 signatures.')
    const html = renderToStaticMarkup(<Overview {...props} agentWallet={delegate} />)
    for (const href of ['/agent/341553', '/console/341553?tab=mailbox', '/console/341553?tab=wallet', '/contract?agent=341553', '/console/341553?tab=activity']) expect(html).toContain(`href="${href}"`)
  })
  it('renders actual spend amounts and a bounded activity window', () => {
    const spends: Spend[] = [{ blockNumber: 1n, logIndex: 1, transactionHash: `0x${'a'.repeat(64)}` as `0x${string}`, timestamp: 120, delegate, recipient: owner, token: LIMIT_TOKENS.USDT, amount: 1n }]
    expect(renderToStaticMarkup(<SpendRows spends={spends} />)).toContain('0.000000000000000001 USDT')
    const html = renderToStaticMarkup(<ActivityWindowLabel window={{ spends, fromBlock: 1n, toBlock: 2n, fromTime: 60, toTime: 120, stopped: true }} />)
    expect(html).toContain('last ~1 minutes'); expect(html).toContain('Scan stopped')
  })
  it.each([null, 'unknown', 'overview', 'wallet', 'mailbox', 'activity', 'connect'])('selects the requested tab with Overview as default: %s', (tab) => {
    mock.tab = tab
    const html = renderToStaticMarkup(<ConsoleShell {...props} />)
    const expected = tab && ['overview', 'wallet', 'mailbox', 'activity', 'connect'].includes(tab) ? tab : 'overview'
    expect(html).toContain(`aria-current="page" href="/console/341553?tab=${expected}"`)
    expect(html.indexOf('?tab=overview')).toBeLessThan(html.indexOf('?tab=wallet'))
    expect(html.indexOf('?tab=wallet')).toBeLessThan(html.indexOf('?tab=mailbox'))
    expect(html.indexOf('?tab=mailbox')).toBeLessThan(html.indexOf('?tab=activity'))
    expect(html.indexOf('?tab=activity')).toBeLessThan(html.indexOf('?tab=connect'))
  })
})


describe('treasury payment form', () => {
  it.each([null, owner])('asks non-delegates to connect a spending key: %s', (address) => {
    mock.address = address
    const html = renderToStaticMarkup(<WalletAndLimits {...props} />)
    expect(html).toContain('Pay from the treasury (as a spending key)')
    expect(html).toContain('Connect a spending key to pay from the treasury.')
    expect(html).toContain('owners move funds with Withdraw.')
    expect(html).toContain('type="submit" disabled="">Pay from the treasury')
  })
  it('lets a connected delegate enter a payment without owner acknowledgement', () => {
    mock.address = delegate
    const html = renderToStaticMarkup(<WalletAndLimits {...props} />)
    expect(html).not.toContain('Connect a spending key to pay from the treasury.')
    expect(html).not.toContain('Connect the wallet that owns this agent or treasury.')
    expect(html).toContain('Recipient address<input')
    expect(html).toContain('20 USDT left this period · resets 1970-01-02 00:00:00 UTC')
    expect(html).toContain(`<select><option value="${LIMIT_TOKENS.USDT}" selected="">USDT</option></select>`)
    expect(html).toContain('type="submit">Pay from the treasury')
    expect(html).not.toContain('checked=""')
    expect(html).toContain('pays its own BNB gas')
    expect(html).toContain('This sends real funds from the treasury to the address you type. It cannot be undone.')
  })
  it('hides payments while spending is off or no treasury exists', () => {
    for (const state of [{ ...ready, moduleEnabled: false }, { status: 'none' as const, safe: owner }] as EnforcedResult[]) {
      mock.snapshot!.state = state
      expect(renderToStaticMarkup(<WalletAndLimits {...props} />)).not.toContain('Pay from the treasury (as a spending key)')
    }
  })
  it('shows the delivered name address beside the number address in the console', () => {
    const html = renderToStaticMarkup(<ConsoleShell {...props} emailAlias="robot@openagent.ing" />)
    expect(html).toContain('341553@openagent.ing')
    expect(html).toContain('robot@openagent.ing')
  })
})
