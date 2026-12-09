'use client'

import { useEffect, useRef, useState } from 'react'
import { formatUnits, type Address } from 'viem'
import { BscScanLink } from '@/components/BscScan'
import { LIMIT_TOKENS, treasuryAddress } from '@/lib/bsc/safe'
import { readSafeActivity, type ActivityWindow, type Spend } from '@/lib/bsc/safeActivity'
import { errorText, same, utc, type TreasuryProps } from './model'
import css from './treasury.module.css'

export function useActivity(safe: Address) {
  const [window, setWindow] = useState<ActivityWindow | null>(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  const generation = useRef(0)
  async function load(day = false) {
    controller.current?.abort()
    const current = ++generation.current
    const abort = new AbortController(); controller.current = abort
    setBusy(true); setError(''); setWindow(null)
    try {
      const result = await readSafeActivity(safe, { day, signal: abort.signal, onProgress: (next) => { if (current === generation.current) setWindow(next) } })
      if (current === generation.current) setWindow(result)
    } catch (e) { if (current === generation.current) setError(errorText(e)) }
    finally { if (current === generation.current) setBusy(false) }
  }
  useEffect(() => {
    void load()
    return () => { generation.current++; controller.current?.abort() }
    // The address identifies this scan; progress does not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safe])
  return { window, busy, error, load, stop: () => controller.current?.abort() }
}
export function SpendRows({ spends }: { spends: Spend[] }) {
  return <table className={css.activity}><thead><tr><th>Time (UTC)</th><th>Spending key</th><th>Recipient</th><th>Amount</th><th>Transaction</th></tr></thead><tbody>{spends.map((spend) => {
    const symbol = Object.entries(LIMIT_TOKENS).find(([, token]) => same(token, spend.token))?.[0]
    return <tr key={`${spend.transactionHash}:${spend.logIndex}`}><td data-label="Time"><time dateTime={new Date(spend.timestamp * 1000).toISOString()}>{utc(spend.timestamp)}</time></td><td data-label="Key"><BscScanLink kind="address" value={spend.delegate} /></td><td data-label="Recipient"><BscScanLink kind="address" value={spend.recipient} /></td><td data-label="Amount">{symbol ? `${formatUnits(spend.amount, 18)} ${symbol}` : <>{spend.amount.toString()} base units · <BscScanLink kind="address" value={spend.token} /></>}</td><td data-label="Transaction"><BscScanLink kind="tx" value={spend.transactionHash} /></td></tr>
  })}</tbody></table>
}
export function ActivityWindowLabel({ window }: { window: ActivityWindow }) {
  return <p className={css.muted}>Spends in the last ~{Math.ceil((window.toTime - window.fromTime) / 60)} minutes before {utc(window.toTime)}. {window.stopped ? 'Scan stopped; only the completed ranges are shown.' : ''}</p>
}
export function Activity(props: TreasuryProps) {
  const safe = treasuryAddress(props.owner as Address, BigInt(props.agentId))
  const activity = useActivity(safe)
  return <div className={css.root}><section className={`record-section ${css.panel}`}><div className={css.heading}><h2>{props.name} · Treasury activity</h2><BscScanLink kind="address" value={safe} /></div><p>Transfers made by spending keys through the Allowance Module. Owner withdrawals and deposits are not included.</p><div className={css.actions}><button className="btn btn-ghost" disabled={activity.busy} onClick={() => void activity.load()}>Refresh latest 10,000 blocks</button><button className="btn btn-ghost" disabled={activity.busy} onClick={() => void activity.load(true)}>Load the last 24 hours</button>{activity.busy && <button className="btn btn-ghost" onClick={activity.stop}>Stop loading</button>}</div>{activity.error && <p role="alert" className="notice error">{activity.error}</p>}{activity.busy && <p role="status">Reading earlier blocks… {activity.window ? `${(activity.window.toBlock - activity.window.fromBlock + 1n).toString()} blocks read` : 'Starting scan'}</p>}{activity.window && <><ActivityWindowLabel window={activity.window} />{activity.window.spends.length ? <SpendRows spends={activity.window.spends} /> : <p>No spends found in the completed window.</p>}</>}</section></div>
}
