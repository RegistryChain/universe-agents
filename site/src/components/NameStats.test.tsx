import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Activity, StatTiles } from './NameStats'

const W = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
const TX = `0x${'ab'.repeat(32)}` as const

describe('stats', () => {
  it('shows the four counters with their labels', () => {
    const html = renderToStaticMarkup(<StatTiles s={{ names: 12, holders: 1042, checkIns: 30, payments: 7 }} />)
    expect(html).toContain('<dt>Pages claimed</dt><dd>12</dd>')
    expect(html).toContain('<dt>Agent ID holders seen</dt><dd>1,042</dd>')
    expect(html).toContain('<dt>Wallets checked in</dt><dd>30<small')
    expect(html).toContain('Distinct wallets checked in, including wallets without an Agent ID.')
    expect(html).toContain('<dt>Payments by name</dt><dd>7</dd>')
  })

  it('shows only positive counters without changing their values', () => {
    const html = renderToStaticMarkup(<StatTiles s={{ names: 0, holders: 0, checkIns: 2, payments: 0 }} />)
    expect(html).toContain('<dt>Wallets checked in</dt><dd>2<small')
    expect(html).not.toContain('Pages claimed')
    expect(html).not.toContain('Agent ID holders seen')
    expect(html).not.toContain('Payments by name')
  })

  it('explains when all counters are zero', () => {
    const html = renderToStaticMarkup(<StatTiles s={{ names: 0, holders: 0, checkIns: 0, payments: 0 }} />)
    expect(html).toContain('Launched this week. Every claim, check-in and payment appears here as it lands on chain.')
    expect(html).not.toContain('<dl')
  })

  it('activity: plain event names, the payee for payments, wallet and transaction on BscScan', () => {
    const html = renderToStaticMarkup(
      <Activity
        recent={[
          { type: 'PaidToken', wallet: W, handle: 'luna', txHash: TX, blockNumber: 70_000_001 },
          { type: 'CheckedIn', wallet: W, handle: '', txHash: TX, blockNumber: 70_000_000 },
        ]}
      />,
    )
    expect(html).toContain('<strong>Paid in USDT or USDC</strong> to <a href="/name/luna">luna.ai</a>')
    expect(html).toContain('<strong>Checked in</strong> · wallet')
    expect(html).toContain(`https://bscscan.com/address/${W}`)
    expect(html).toContain(`https://bscscan.com/tx/${TX}`)
    expect(html).toContain('block 70,000,001')
  })

  it('says so when there is no activity yet', () => {
    expect(renderToStaticMarkup(<Activity recent={[]} />)).toContain('No activity yet.')
  })
})
