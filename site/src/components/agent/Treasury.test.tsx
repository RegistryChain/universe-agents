import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { APEX } from '@/lib/bsc/apex'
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
const render = async (result: TreasuryResult, limits?: string) => renderToStaticMarkup(await Treasury({ result: Promise.resolve(result), source: 'agent', limits }))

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
      expect(html).toContain('Open Agent never holds funds or keys.')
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
