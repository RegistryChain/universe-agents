import { BscScanLink } from '@/components/BscScan'
import type { TreasuryResult } from '@/lib/bsc/treasury'

import styles from './Reputation.module.css'

const custody = 'Read-only. Spending rules and limits are set in the wallet itself; Open Agent never holds funds or keys.'

export function TreasuryLoading() {
  return <section className="record-section" aria-labelledby="agent-treasury" aria-busy="true">
    <div className="record-section-heading"><h2 id="agent-treasury">Treasury</h2><span>balances read live from BNB Chain</span></div>
    <div className={styles.body}><p role="status">Reading balances…</p><p className={styles.note}>{custody}</p></div>
  </section>
}

export async function Treasury({ result, source }: { result: Promise<TreasuryResult>; source: 'agent' | 'owner' }) {
  const treasury = await result
  return <section className="record-section" aria-labelledby="agent-treasury">
    <div className="record-section-heading"><h2 id="agent-treasury">Treasury</h2><span>balances read live from BNB Chain</span></div>
    <div className={styles.body}>
      {treasury.status !== 'no-wallet' && <p>{source === 'agent' ? 'Agent wallet' : 'Owner’s wallet'} · <BscScanLink kind="address" value={treasury.wallet} /></p>}
      {treasury.status === 'ok' ? <>
        <dl className={styles.metrics}>{treasury.balances.map((balance) => <div key={balance.symbol}><dt>{balance.symbol}</dt><dd title={`${balance.exact} ${balance.symbol}`}>{balance.amount}</dd></div>)}</dl>
        <p className={styles.note}>Balances are cached for up to one minute.</p>
      </> : <p>{treasury.status === 'no-wallet' ? 'No wallet is listed for this agent yet.' : 'Balances could not be read right now.'}</p>}
      <p className={styles.note}>{custody}</p>
    </div>
  </section>
}
