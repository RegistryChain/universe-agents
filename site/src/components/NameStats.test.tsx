import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Activity, StatTiles } from './NameStats'

const W = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
const TX = `0x${'ab'.repeat(32)}` as const

describe('stats', () => {
  it('shows the four counters with their labels', () => {
    const html = renderToStaticMarkup(<StatTiles s={{ names: 12, holders: 1042, checkIns: 30, payments: 7 }} />)
    expect(html).toContain('<dt>Names claimed</dt><dd>12</dd>')
    expect(html).toContain('<dt>Agent ID holders seen</dt><dd>1,042</dd>')
    expect(html).toContain('<dt>Wallets checked in</dt><dd>30</dd>')
    expect(html).toContain('<dt>Payments by name</dt><dd>7</dd>')
  })

  it('activity: plain event names, the payee for payments, wallet and transaction on BscScan', () => {
    const html = renderToStaticMarkup(
      <Activity
        recent={[
          { type: 'PaidToken', wallet: W, label: 'luna-trader', txHash: TX, blockNumber: 70_000_001 },
          { type: 'CheckedIn', wallet: W, label: '', txHash: TX, blockNumber: 70_000_000 },
        ]}
      />,
    )
    expect(html).toContain('<strong>Paid in USDT or USDC</strong> to <a href="/name/luna-trader">luna-trader.universe.eth</a>')
    expect(html).toContain('<strong>Checked in</strong> · wallet')
    expect(html).toContain(`https://bscscan.com/address/${W}`)
    expect(html).toContain(`https://bscscan.com/tx/${TX}`)
    expect(html).toContain('block 70,000,001')
  })

  it('says so when there is no activity yet', () => {
    expect(renderToStaticMarkup(<Activity recent={[]} />)).toContain('No activity yet.')
  })
})
