import Link from 'next/link'

import type { CheckResult } from '@/lib/bsc/check'

import { BscScanLink } from './BscScan'

const VERDICT: Record<CheckResult['verdict'], { text: string; className: string; note: string }> = {
  verified: {
    text: 'Verified',
    className: 'pill pill-verified',
    note: 'Holds an Agent ID, claimed its page here, and still controls any agent it linked. It can be paid by name.',
  },
  unverified: {
    text: 'Not verified',
    className: 'pill pill-warn',
    note: 'Something is missing below. Do not pay this wallet by name.',
  },
  unknown: { text: 'Unknown', className: 'pill', note: 'No Agent ID and no claimed page here.' },
}

/** The trust check's answer in words: verdict, name, wallet and every reason. `payable` adds the Pay link for a verified name. */
export function CheckCard({ result, payable = false }: { result: CheckResult; payable?: boolean }) {
  const v = VERDICT[result.verdict]
  return (
    <section aria-label="Trust check result" className="card feature-card">
      <div className="name-row">
        <span className={v.className}>{v.text}</span>
        <strong style={{ overflowWrap: 'anywhere' }}>{result.name ?? result.query}</strong>
      </div>
      <p className="card-desc">{v.note}</p>
      {result.address && (
        <p className="card-desc">
          Wallet: <BscScanLink kind="address" value={result.address} />
        </p>
      )}
      <ul className="card-desc">
        {result.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {result.handle && (
        <div className="card-foot">
          <Link className="btn btn-ghost" href={`/name/${result.handle}`}>
            Profile
          </Link>
          {payable && result.verdict === 'verified' && (
            <Link className="btn" href={`/pay/${result.handle}`}>
              Pay {result.name}
            </Link>
          )}
        </div>
      )}
    </section>
  )
}
