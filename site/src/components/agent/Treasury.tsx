import { BscScanLink } from '@/components/BscScan'
import { readTreasury, TREASURY_SPENDERS, type TreasuryResult } from '@/lib/bsc/treasury'

import type { EnforcedResult } from '@/lib/bsc/safe'

import styles from './Reputation.module.css'

const custody = "Read-only. Open Agent holds no keys and no funds; the Safe's owners control the treasury."
const binanceLimits = 'A Binance Agentic Wallet enforces its limits inside Binance. They are set in the Binance App and cannot be read or verified by anyone else. On-chain limits above apply on top.'
const spenderNames = { escrow: "BNB Chain's escrow", permit2: 'Permit2' } as const

function period(minutes: number): string {
  if (minutes === 0) return 'one time, no reset'
  if (minutes % 1440 === 0) return `${minutes / 1440} ${minutes === 1440 ? 'day' : 'days'}`
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
}

function EnforcedRules({ enforced, balances, agentId }: { enforced: EnforcedResult; balances: TreasuryResult | null; agentId?: string }) {
  if (enforced.status === 'none') return <div className={styles.spendingRules}>
    <p className={styles.note}>No treasury with on-chain limits is set up for this agent.</p>
    {agentId && <a href={`/console/${agentId}?tab=wallet`}>Set up a treasury with spending limits</a>}
  </div>
  if (enforced.status === 'unavailable') return <div className={styles.spendingRules}><p className={styles.note}>On-chain limits could not be read right now.</p></div>
  return <div className={styles.spendingRules}>
    {enforced.moduleEnabled && enforced.delegates.length > 0 ? <>
      <h3>Enforced on chain</h3>
      <p>Treasury: Safe <BscScanLink kind="address" value={enforced.safe} /> ({enforced.threshold} of {enforced.owners.length} owners)</p>
      {enforced.delegates.map(({ delegate, isAgentWallet, limits }) => <div className={styles.delegateLimits} key={delegate}>
        <p>Spender: <BscScanLink kind="address" value={delegate} />{isAgentWallet ? " (this agent's wallet)" : ''}</p>
        {limits.length ? limits.map((limit) => <p key={limit.tokenAddress}>
          <strong title={`${limit.amountExact} ${limit.token}`}>
            {limit.paused ? `Paused · ${limit.token}` : `${limit.amount} ${limit.token}${limit.resetMinutes === 0 ? ' (one time, no reset)' : ` per period (${period(limit.resetMinutes)})`}`}
          </strong>
          {' · '}<span title={limit.spentExact}>{limit.spent} spent</span>{' · '}<span title={limit.leftExact}>{limit.left} left</span>
          {limit.nextResetAt !== null && <> · resets <time dateTime={new Date(limit.nextResetAt * 1000).toISOString()}>{new Date(limit.nextResetAt * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC')}</time></>}
        </p>) : <p>No token allowance is set for this key.</p>}
      </div>)}
      <p className={styles.note}>The agent can send up to this amount to any address in each period. Limits are per period, not per rolling day: spending just before and just after a reset can reach twice the amount.</p>
      <p className={styles.note}>Rules by <BscScanLink kind="address" value="0xCFbFaC74C26F8647cBDb8c5caf80BB5b32E43134">Safe&apos;s Allowance Module v0.1.0</BscScanLink> on BNB Chain: no admin, not upgradeable, audited by G0 Group in 2020. The Safe&apos;s owners can change limits or move everything. Later fixes exist in v1.0.0, which is not deployed on BNB Chain.</p>
    </> : <p>A treasury Safe exists at <BscScanLink kind="address" value={enforced.safe} />, with no spending limit set for an agent key.</p>}
    <h3>In the treasury</h3>
    {balances?.status === 'ok' ? <dl className={styles.metrics}>{balances.balances.map((balance) => <div key={balance.symbol}><dt>{balance.symbol}</dt><dd title={`${balance.exact} ${balance.symbol}`}>{balance.amount}</dd></div>)}</dl> : <p>Treasury balances could not be read right now.</p>}
    <p className={styles.note}>On-chain limits and balances are cached for up to one minute.</p>
  </div>
}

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
      <div className={styles.spendingRules}><p role="status">Reading on-chain limits…</p></div>
      <DeclaredRules limits={limits} />
      <div className={styles.spendingRules}><h3>Seen on chain</h3><p role="status">Reading approvals…</p></div>
      <p className={styles.note}>{binanceLimits}</p>
      <p className={styles.note}>{custody}</p>
    </div>
  </section>
}

export async function Treasury({ result, enforced, source, limits, agentId }: { result: Promise<TreasuryResult>; enforced: Promise<EnforcedResult>; source: 'agent' | 'owner'; limits?: string; agentId?: string }) {
  const balancesRead = enforced.then((value) => value.status === 'ok' ? readTreasury(value.safe) : null)
  const [treasury, enforcedResult, safeBalances] = await Promise.all([result, enforced, balancesRead])
  const approvals = treasury.status === 'ok' ? treasury.allowances.filter((allowance) => allowance.amount !== '0') : []
  return <section className="record-section" aria-labelledby="agent-treasury">
    <div className="record-section-heading"><h2 id="agent-treasury">Treasury and spending rules</h2><span>balances and approvals read from BNB Chain</span></div>
    <div className={styles.body}>
      {treasury.status !== 'no-wallet' && <p>{source === 'agent' ? 'Agent wallet' : 'Owner’s wallet'} · <BscScanLink kind="address" value={treasury.wallet} /></p>}
      {treasury.status === 'ok' ? <>
        <dl className={styles.metrics}>{treasury.balances.map((balance) => <div key={balance.symbol}><dt>{balance.symbol}</dt><dd title={`${balance.exact} ${balance.symbol}`}>{balance.amount}</dd></div>)}</dl>
        <p className={styles.note}>Balances and approvals are cached for up to one minute.</p>
      </> : <p>{treasury.status === 'no-wallet' ? 'No wallet is listed for this agent yet.' : 'Balances could not be read right now.'}</p>}
      <EnforcedRules enforced={enforcedResult} balances={safeBalances} agentId={agentId} />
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
