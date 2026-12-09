import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { APEX } from '@/lib/bsc/apex'
import type { EnforcedResult } from '@/lib/bsc/safe'
import { NATIVE, SAFE_BSC } from '@/lib/bsc/safe'
import type { TreasuryResult } from '@/lib/bsc/treasury'
import { Treasury, TreasuryLoading } from './Treasury'

const wallet = '0x1111111111111111111111111111111111111111'
const empty: Extract<TreasuryResult, { status: 'ok' }> = {
  status: 'ok', wallet,
  balances: [{ symbol: 'BNB', amount: '0', exact: '0' }, { symbol: 'USDT', amount: '0', exact: '0' }, { symbol: 'USDC', amount: '0', exact: '0' }],
  allowances: [
    { token: 'USDT', spender: 'escrow', amount: '0', unlimited: false },
    { token: 'USDT', spender: 'permit2', amount: '0', unlimited: false },
    { token: 'USDC', spender: 'escrow', amount: '0', unlimited: false },
    { token: 'USDC', spender: 'permit2', amount: '0', unlimited: false },
  ],
}
const balances = vi.hoisted(() => vi.fn())
vi.mock('@/lib/bsc/treasury', async (importOriginal) => ({ ...await importOriginal<typeof import('@/lib/bsc/treasury')>(), readTreasury: balances }))
const render = async (result: TreasuryResult, limits?: string, enforced: EnforcedResult = { status: 'none', safe: wallet }) => renderToStaticMarkup(await Treasury({ result: Promise.resolve(result), enforced: Promise.resolve(enforced), source: 'agent', limits }))

describe('Treasury spending rules', () => {
  it('keeps the declaration and Binance explanation in loading, unavailable and no-wallet states', async () => {
    const limits = '<img src=x onerror=alert(1)>'
    const states = [renderToStaticMarkup(<TreasuryLoading limits={limits} />), await render({ status: 'unavailable', wallet }, limits), await render({ status: 'no-wallet' }, limits)]
    for (const html of states) {
      expect(html).toContain('id="agent-treasury"')
      expect(html).toContain('Treasury and spending rules')
      expect(html).toContain('Declared by the owner')
      expect(html).toContain('declared, not verified')
      expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
      expect(html).not.toContain('<img')
      expect(html).toContain('Seen on chain')
      expect(html).toContain('They are set in the Binance App and cannot be read or verified by anyone else.')
      expect(html).toContain('Open Agent holds no keys and no funds; the Safe&#x27;s owners control the treasury.')
      expect(html).not.toContain('No open USDT')
    }
  })

  it('states missing declarations and zero approvals without a safety claim', async () => {
    const html = await render(empty)
    expect(html).toContain('The owner has not declared any spending rules.')
    expect(html).toContain('No open USDT or USDC approval to BNB Chain&#x27;s escrow or to Permit2.')
    expect(html).not.toMatch(/safe|risky|pill-verified/)
    expect(renderToStaticMarkup(<TreasuryLoading />)).toContain('The owner has not declared any spending rules.')
  })

  it('links each nonzero approval to its spender and distinguishes dust, finite and unlimited amounts', async () => {
    const html = await render({ ...empty, allowances: [
      { token: 'USDT', spender: 'escrow', amount: '25', unlimited: false },
      { token: 'USDT', spender: 'permit2', amount: '0', unlimited: false },
      { token: 'USDC', spender: 'escrow', amount: '< 0.01', unlimited: false },
      { token: 'USDC', spender: 'permit2', amount: 'huge', unlimited: true },
    ] }, 'Address-book payments only.')
    expect(html).toContain(`href="https://bscscan.com/address/${APEX.commerce}"`)
    expect(html).toContain('href="https://bscscan.com/address/0x000000000022D473030F116dDEE9F6B43aC78BA3"')
    expect(html.match(/approved to/g)).toHaveLength(3)
    expect(html).toContain('</a>: 25')
    expect(html).toContain('</a>: &lt; 0.01')
    expect(html).toContain('Permit2</a>: unlimited')
    expect(html).not.toContain('huge')
    expect(html).not.toContain('No open USDT')
    expect(html).toContain('Address-book payments only.')
  })
})

const onchain: Extract<EnforcedResult, { status: 'ok' }> = {
  status: 'ok', safe: wallet, owners: [wallet, '0x2222222222222222222222222222222222222222'], threshold: 2, moduleEnabled: true,
  delegates: [{ delegate: wallet, isAgentWallet: true, limits: [{ token: 'BNB', tokenAddress: NATIVE, decimals: 18, amount: '50', amountExact: '50', spent: '30', spentExact: '30', left: '20', leftExact: '20', resetMinutes: 1440, nextResetAt: 86400, transfers: 1, paused: false }] }],
}

describe('enforced treasury panel', () => {
  it('keeps absence, read failure and pending reads distinct', async () => {
    expect(await render(empty)).toContain('No treasury with on-chain limits is set up for this agent.')
    const failed = await render(empty, undefined, { status: 'unavailable', safe: wallet })
    expect(failed).toContain('On-chain limits could not be read right now.')
    expect(failed).not.toContain('No treasury with on-chain limits')
    const loading = renderToStaticMarkup(<TreasuryLoading />)
    expect(loading).toContain('Reading on-chain limits…')
    expect(loading).not.toContain('No treasury with on-chain limits')
  })
  it('renders balances, fixed-period limits, authority and the owner declaration together', async () => {
    balances.mockResolvedValue(empty)
    const html = await render(empty, 'Only pay approved recipients.', onchain)
    expect(balances).toHaveBeenCalledWith(wallet)
    expect(html).toContain('Enforced on chain')
    expect(html.indexOf('Enforced on chain')).toBeLessThan(html.indexOf('Declared by the owner'))
    expect(html).toContain(`href="https://bscscan.com/address/${wallet}"`)
    expect(html).toContain('(2 of 2 owners)')
    expect(html).toContain('(this agent&#x27;s wallet)')
    expect(html).toContain('50 BNB per period (1 day)')
    expect(html).toContain('30 spent')
    expect(html).toContain('20 left')
    expect(html).toContain('1970-01-02 00:00:00 UTC')
    expect(html).toContain('In the treasury')
    expect(html).toContain('any address in each period')
    expect(html).toContain('twice the amount')
    expect(html).toContain(`href="https://bscscan.com/address/${SAFE_BSC.allowanceModule}"`)
    expect(html).toContain('no admin, not upgradeable, audited by G0 Group in 2020')
    expect(html).toContain('owners can change limits or move everything')
    expect(html).toContain('Only pay approved recipients.')
    expect(html).toContain('On-chain limits above apply on top.')
  })
  it.each([[10080, '7 days'], [90, '90 minutes'], [0, 'one time, no reset']])('formats period %s', async (minutes, label) => {
    balances.mockResolvedValue(empty)
    const limit = { ...onchain.delegates[0].limits[0], resetMinutes: minutes, nextResetAt: minutes === 0 ? null : 86400 }
    const html = await render(empty, undefined, { ...onchain, delegates: [{ ...onchain.delegates[0], limits: [limit] }] })
    expect(html).toContain(label)
    if (minutes === 0) expect(html).not.toContain('resets <time')
  })
  it('shows pause and marks only the registered wallet', async () => {
    balances.mockResolvedValue(empty)
    const html = await render(empty, undefined, { ...onchain, delegates: [{ ...onchain.delegates[0], isAgentWallet: false, limits: [{ ...onchain.delegates[0].limits[0], amount: '0', amountExact: '0', left: '0', leftExact: '0', paused: true }] }] })
    expect(html).toContain('Paused · BNB')
    expect(html).not.toContain('this agent&#x27;s wallet')
    expect(html).not.toContain('50 BNB per period')
  })
  it.each([{ ...onchain, moduleEnabled: false }, { ...onchain, delegates: [] }])('shows a Safe without an active delegate allowance', async (enforced) => {
    balances.mockResolvedValue(empty)
    const html = await render(empty, undefined, enforced)
    expect(html).toContain('A treasury Safe exists at')
    expect(html).toContain('with no spending limit set for an agent key.')
    expect(html).not.toContain('Enforced on chain')
    expect(html).toContain('In the treasury')
  })
  it('does not erase limits if the separate balance read fails', async () => {
    balances.mockResolvedValue({ status: 'unavailable', wallet })
    const html = await render(empty, undefined, onchain)
    expect(html).toContain('Enforced on chain')
    expect(html).toContain('Treasury balances could not be read right now.')
  })
})

it('links an undeployed treasury to this agent console when the id is supplied', async () => {
  const html = renderToStaticMarkup(await Treasury({ result: Promise.resolve(empty), enforced: Promise.resolve({ status: 'none', safe: wallet }), source: 'agent', agentId: '341553' }))
  expect(html).toContain('href="/console/341553?tab=wallet"')
  expect(html).toContain('Set up a treasury with spending limits')
})
