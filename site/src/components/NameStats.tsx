import Link from 'next/link'

import type { stats } from '@/lib/bsc/stats'

import { BscScanLink } from './BscScan'

type Stats = Awaited<ReturnType<typeof stats>>

/** The contract's live counters. */
export function StatTiles({ s }: { s: Pick<Stats, 'names' | 'holders' | 'checkIns' | 'payments'> }) {
  const tiles: [string, number][] = [
    ['Pages claimed', s.names],
    ['Agent ID holders seen', s.holders],
    ['Wallets checked in', s.checkIns],
    ['Payments by name', s.payments],
  ]
  const visibleTiles = tiles.filter(([, value]) => value > 0)
  if (!visibleTiles.length) return <p className="notice">Launched this week. Every claim, check-in and payment appears here as it lands on chain.</p>
  return (
    <dl className="stat-row">
      {visibleTiles.map(([k, v]) => (
        <div className="card feature-card" key={k}>
          <dt>{k}</dt>
          <dd>{v.toLocaleString('en-US')}{k === 'Wallets checked in' && <small className="hint" style={{ display: 'block' }}>Distinct wallets checked in, including wallets without an Agent ID.</small>}</dd>
        </div>
      ))}
    </dl>
  )
}

const EVENTS: Record<string, string> = {
  NameClaimed: 'Page claimed',
  TextChanged: 'Record set',
  AgentLinked: 'Agent linked',
  AgentUnlinked: 'Agent unlinked',
  CheckedIn: 'Checked in',
  Paid: 'Paid in BNB',
  PaidToken: 'Paid in USDT or USDC',
}

/** Latest contract events, newest first, each with its wallet and transaction on BscScan. */
export function Activity({ recent }: { recent: Stats['recent'] }) {
  if (!recent.length) return <p className="notice">No activity yet.</p>
  return (
    <ol className="activity">
      {recent.map((r, i) => (
        <li key={`${r.txHash}-${i}`}>
          <strong>{EVENTS[r.type] ?? r.type}</strong>
          {r.handle && (
            <>
              {r.type === 'Paid' || r.type === 'PaidToken' ? ' to ' : ' · '}
              <Link href={`/name/${r.handle}`}>{r.handle}.ai</Link>
            </>
          )}{' '}
          · wallet <BscScanLink kind="address" value={r.wallet} /> · block {r.blockNumber.toLocaleString('en-US')} ·{' '}
          <BscScanLink kind="tx" value={r.txHash}>
            Transaction
          </BscScanLink>
        </li>
      ))}
    </ol>
  )
}
