import Link from 'next/link'

import type { stats } from '@/lib/bsc/stats'

import { BscScanLink } from './BscScan'

type Stats = Awaited<ReturnType<typeof stats>>

/** The contract's live counters. */
export function StatTiles({ s }: { s: Pick<Stats, 'names' | 'holders' | 'checkIns' | 'payments'> }) {
  const tiles: [string, number][] = [
    ['Names claimed', s.names],
    ['Agent ID holders seen', s.holders],
    ['Wallets checked in', s.checkIns],
    ['Payments by name', s.payments],
  ]
  return (
    <dl className="stat-row">
      {tiles.map(([k, v]) => (
        <div className="card feature-card" key={k}>
          <dt>{k}</dt>
          <dd>{v.toLocaleString('en-US')}</dd>
        </div>
      ))}
    </dl>
  )
}

const EVENTS: Record<string, string> = {
  NameClaimed: 'Name claimed',
  NameReleased: 'Name released',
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
          {r.label && (
            <>
              {r.type === 'Paid' || r.type === 'PaidToken' ? ' to ' : ' · '}
              <Link href={`/name/${r.label}`}>{r.label}.universe.eth</Link>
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
