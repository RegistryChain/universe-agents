import Link from 'next/link'

import type { CheckResult } from '@/lib/bsc/check'
import type { ReputationSummary } from '@/lib/directory/reputation'

import styles from './Reputation.module.css'

const shown = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 })

export function Reputation({ reputation, trust }: { reputation: ReputationSummary; trust: CheckResult | null }) {
  // A trust check by address may return an unclaimed handle: never publish that name beside its wallet.
  const handle = trust?.claimed ? trust.handle : null
  const hasPayments = !!trust && trust.paymentsReceived > 0
  const empty = !reputation.hasRatings && !hasPayments

  return <section className="record-section" aria-labelledby="agent-reputation">
    <div className="record-section-heading"><h2 id="agent-reputation">Reputation</h2><span>from the chain</span></div>
    <div className={styles.body}>
      {empty ? <p>{trust ? 'Nothing recorded yet. Registry ratings and payments by name will appear here.' : 'No ratings indexed yet. Payment history could not be read right now.'}</p> : <>
        {reputation.hasRatings ? <>
          <h3>Registry ratings</h3>
          <dl className={styles.metrics}>
            {reputation.ratings !== null && <div><dt>Ratings</dt><dd>{shown(reputation.ratings)}</dd></div>}
            {reputation.wallets !== null && <div><dt>Distinct wallets</dt><dd>{shown(reputation.wallets)}</dd></div>}
            {reputation.average !== null && <div><dt>{reputation.averagePerWallet ? 'Average per wallet' : 'Average rating'}</dt><dd>{shown(reputation.average)}</dd></div>}
          </dl>
          {reputation.ranked !== null && <p className={styles.note}>{reputation.ranked ? 'Ranked · rated by five or more wallets.' : 'Not ranked yet · ranking starts at five distinct rating wallets.'}</p>}
        </> : <p>No registry ratings indexed yet.</p>}
        <h3>Payments by name · owner’s wallet</h3>
        {hasPayments ? <dl className={styles.metrics}>
          <div><dt>Payments received</dt><dd>{shown(trust!.paymentsReceived)}</dd></div>
          <div><dt>Distinct payers</dt><dd>{shown(trust!.distinctPayers)}</dd></div>
          <div><dt>Payers holding an Agent ID</dt><dd>{shown(trust!.distinctHolderPayers)}</dd></div>
        </dl> : <p>{trust ? 'No payments recorded yet.' : 'Payment history could not be read right now.'}</p>}
      </>}
      {handle && <p className={styles.note}>Owner’s claimed Agent ID name: <Link href={`/name/${encodeURIComponent(handle)}`}>{handle}.ai</Link></p>}
      <p className={styles.note}>Ratings come from the ERC-8004 Reputation Registry on BNB Chain as indexed. Payment receipts come from Open Agent’s payment contract; Agent ID ownership is recorded at payment time. These are separate signals, not proof of completed work.</p>
    </div>
  </section>
}
