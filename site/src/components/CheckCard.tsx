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
        {result.kyc && (
          <Link
            className="pill pill-verified"
            href="/trust#kyc"
            title="This wallet holds a Binance Account Bound token: a person who passed Binance's identity check stands behind it. No personal data is shown. Read live from BNB Chain. Click to read what the mark means."
          >
            ✓ KYC · BAB token
          </Link>
        )}
        {result.verifiedHuman && <Link className="pill pill-verified" href="/trust#kyc" title="This wallet is marked as a verified human by the third-party xHuman binder on BNB Chain.">✓ Verified human · xHuman</Link>}
        {result.registered && !result.address && <span className="pill">Registered Agent ID name</span>}
        <strong style={{ overflowWrap: 'anywhere' }}>{result.name ?? result.query}</strong>
      </div>
      {/* A name with no claimed page may still be a registered Agent ID: the site does not say either way. */}
      <p className="card-desc">
        {result.verdict === 'unknown' && !result.address ? result.registered ? 'This Agent ID name is registered. Its holder has not claimed a page here, so the wallet and other facts stay private.' : 'This name is not registered in the Agent ID registry.' : v.note}
      </p>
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
