import { BscScanLink } from '@/components/BscScan'
import { TREASURY_SPENDERS, type TreasuryResult } from '@/lib/bsc/treasury'

import styles from './Reputation.module.css'

const custody = 'Read-only. Spending rules and limits are set in the wallet itself; Open Agent never holds funds or keys.'
const binanceLimits = 'A Binance Agentic Wallet enforces its limits inside Binance. They are set in the Binance App and cannot be read or verified by anyone else.'
const spenderNames = { escrow: "BNB Chain's escrow", permit2: 'Permit2' } as const

function DeclaredRules({ limits }: { limits?: string }) {
  return <div className={styles.spendingRules}>
    <h3>Declared by the owner <span className={styles.declaredTag}>declared, not verified</span></h3>
    <p>{limits || 'The owner has not declared any spending rules.'}</p>
  </div>
}

export function TreasuryLoading({ limits }: { limits?: string }) {
  return <section className="record-section" aria-labelledby="agent-treasury" aria-busy="true">
    <div className="record-section-heading"><h2 id="agent-treasury">Treasury and spending rules</h2><span>balances and approvals read from BNB Chain</span></div>
    <div className={styles.body}>
      <p role="status">Reading balances…</p>
      <DeclaredRules limits={limits} />
      <div className={styles.spendingRules}><h3>Seen on chain</h3><p role="status">Reading approvals…</p></div>
      <p className={styles.note}>{binanceLimits}</p>
      <p className={styles.note}>{custody}</p>
    </div>
  </section>
}

export async function Treasury({ result, source, limits }: { result: Promise<TreasuryResult>; source: 'agent' | 'owner'; limits?: string }) {
  const treasury = await result
  const approvals = treasury.status === 'ok' ? treasury.allowances.filter((allowance) => allowance.amount !== '0') : []
  return <section className="record-section" aria-labelledby="agent-treasury">
    <div className="record-section-heading"><h2 id="agent-treasury">Treasury and spending rules</h2><span>balances and approvals read from BNB Chain</span></div>
    <div className={styles.body}>
      {treasury.status !== 'no-wallet' && <p>{source === 'agent' ? 'Agent wallet' : 'Owner’s wallet'} · <BscScanLink kind="address" value={treasury.wallet} /></p>}
      {treasury.status === 'ok' ? <>
        <dl className={styles.metrics}>{treasury.balances.map((balance) => <div key={balance.symbol}><dt>{balance.symbol}</dt><dd title={`${balance.exact} ${balance.symbol}`}>{balance.amount}</dd></div>)}</dl>
        <p className={styles.note}>Balances and approvals are cached for up to one minute.</p>
      </> : <p>{treasury.status === 'no-wallet' ? 'No wallet is listed for this agent yet.' : 'Balances could not be read right now.'}</p>}
      <DeclaredRules limits={limits} />
      <div className={styles.spendingRules}>
        <h3>Seen on chain</h3>
        {treasury.status === 'ok' ? approvals.length > 0 ? approvals.map((allowance) => <p key={`${allowance.token}-${allowance.spender}`}>
          {allowance.token} approved to <BscScanLink kind="address" value={TREASURY_SPENDERS[allowance.spender]}>{spenderNames[allowance.spender]}</BscScanLink>: {allowance.unlimited ? 'unlimited' : allowance.amount}
        </p>) : <p>No open USDT or USDC approval to BNB Chain&apos;s escrow or to Permit2.</p> : <p>{treasury.status === 'no-wallet' ? 'Approvals cannot be read without a wallet.' : 'Approvals could not be read right now.'}</p>}
      </div>
      <p className={styles.note}>{binanceLimits}</p>
      <p className={styles.note}>{custody}</p>
    </div>
  </section>
}
