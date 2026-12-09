import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CheckResult } from '@/lib/bsc/check'

import { CheckCard } from './CheckCard'

const W = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'

const VERIFIED: CheckResult = {
  query: 'luna',
  address: W,
  handle: 'luna',
  name: 'luna.ai',
  holdsAgentId: true,
  registered: true,
  claimed: true,
  verified: true,
  agentLinked: false,
  agentId: null,
  agentStillControlled: false,
  checkedIn: true,
  paymentsReceived: 2,
  distinctPayers: 1,
  distinctHolderPayers: 1,
  kyc: false,
  verifiedHuman: false,
  firstSeen: 10,
  verdict: 'verified',
  reasons: ['holds an Agent ID (luna.ai)', 'claimed its page here'],
}

describe('trust check card', () => {
  it('verified: says so in words, lists the reasons, links the profile and the payment', () => {
    const html = renderToStaticMarkup(<CheckCard payable result={VERIFIED} />)
    expect(html).toContain('>Verified<')
    expect(html).toContain('<li>holds an Agent ID (luna.ai)</li>')
    expect(html).toContain(`https://bscscan.com/address/${W}`)
    expect(html).toContain('href="/name/luna"')
    expect(html).toContain('href="/pay/luna"')
  })

  it('no Pay link unless asked for, or when the name is not verified', () => {
    expect(renderToStaticMarkup(<CheckCard result={VERIFIED} />)).not.toContain('/pay/')
    const html = renderToStaticMarkup(<CheckCard payable result={{ ...VERIFIED, holdsAgentId: false, verdict: 'unverified' }} />)
    expect(html).toContain('>Not verified<')
    expect(html).toContain('Do not pay this wallet by name')
    expect(html).not.toContain('/pay/')
  })

  it('a wallet with a Binance KYC token shows the mark', () => {
    expect(renderToStaticMarkup(<CheckCard result={{ ...VERIFIED, kyc: true }} />)).toContain('KYC · BAB token')
    expect(renderToStaticMarkup(<CheckCard result={VERIFIED} />)).not.toContain('KYC · BAB token')
  })

  it('shows the independent xHuman mark and the registered-name privacy explanation', () => {
    expect(renderToStaticMarkup(<CheckCard result={{ ...VERIFIED, verifiedHuman: true }} />)).toContain('Verified human · xHuman')
    expect(renderToStaticMarkup(<CheckCard result={VERIFIED} />)).not.toContain('Verified human · xHuman')
    const html = renderToStaticMarkup(<CheckCard result={{ ...VERIFIED, holdsAgentId: null, address: null, handle: null, name: null, verdict: 'unknown' }} />)
    expect(html).toContain('Registered Agent ID name')
    expect(html).toContain('wallet and other facts stay private')
    expect(html).not.toContain(W)
  })

  it('an unclaimed name: unknown, no wallet, no links', () => {
    const html = renderToStaticMarkup(
      <CheckCard
        payable
        result={{ ...VERIFIED, registered: false, holdsAgentId: null, address: null, handle: null, name: null, query: 'nobody.ai', verdict: 'unknown', reasons: ['nobody.ai has no claimed page here, so it cannot be checked or paid by name'] }}
      />,
    )
    expect(html).toContain('>Unknown<')
    expect(html).toContain('nobody.ai')
    expect(html).not.toContain('bscscan')
    expect(html).not.toContain('href="/')
  })
})
