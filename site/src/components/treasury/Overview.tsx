'use client'

import { LIMIT_TOKENS } from '@/lib/bsc/safe'
import { ActivityWindowLabel, SpendRows, useActivity } from './Activity'
import { same, utc, type TreasuryProps } from './model'
import { LimitBar, useTreasury } from './shared'
import css from './treasury.module.css'

// Ported from AgentFlare (ISC), github.com/LeoFranklin015/AgentFlare
// The status strip and four linked cards follow its overview layout; reads are BNB Chain's.
export function Overview(props: TreasuryProps) {
  const { safe, snapshot, error } = useTreasury(props)
  const activity = useActivity(safe)
  const state = snapshot?.state
  const own = state?.status === 'ok' ? state.delegates.find((key) => key.isAgentWallet) : undefined
  const enabled = state?.status === 'ok' && state.moduleEnabled
  const main = own?.limits.find((limit) => same(limit.tokenAddress, LIMIT_TOKENS.USDT)) ?? own?.limits[0]
  const base = `/console/${props.agentId}`
  return <div className={css.root}>
    <div className={css.strip}><strong>{!state ? 'Reading spending state…' : state.status === 'none' ? 'No treasury yet.' : state.status === 'unavailable' ? 'Spending state unavailable' : enabled ? 'Spending is on' : 'Spending is off'}</strong>{state?.status === 'none' && <p><a href={`${base}?tab=wallet`}>Set up a treasury with spending limits</a></p>}<div>{own?.limits.map((limit) => <p key={limit.tokenAddress}>{enabled ? limit.leftExact : '0'} {limit.token} left this period{enabled ? '' : ' while spending is off'}</p>)}{state?.status === 'ok' && !own && <p>No allowance for this agent&apos;s registered wallet.</p>}</div>{activity.window?.spends[0] && <p>Last spend in this window: {utc(activity.window.spends[0].timestamp)}</p>}</div>
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className={css.grid}>
      <a className={css.card} href={`/agent/${props.agentId}`}><span className="eyebrow">Identity ↗</span><h3>Agent #{props.agentId}</h3><p>Owner <code>{props.owner}</code></p></a>
      <a className={css.card} href={`${base}?tab=mailbox`}><span className="eyebrow">Mailbox ↗</span><h3>Agent messages</h3><p>{props.agentId}@openagent.ing</p></a>
      <a className={css.card} href={`${base}?tab=wallet`}><span className="eyebrow">Treasury ↗</span><h3>{state?.status === 'none' ? 'Set up a treasury' : 'Wallet and limits'}</h3>{main ? <LimitBar limit={main} enabled={enabled} /> : <p>{state?.status === 'ok' ? 'Manage spending keys and balances' : 'Choose a spending key and its limits'}</p>}</a>
      <a className={css.card} href={`/contract?agent=${props.agentId}`}><span className="eyebrow">Work orders ↗</span><h3>Agree on the work</h3><p>Prepare a work order and payment terms.</p></a>
    </div>
    <section className={`record-section ${css.panel}`}><div className={css.heading}><h2>Recent activity</h2><a href={`${base}?tab=activity`}>View all →</a></div>{activity.error && <p role="alert">{activity.error}</p>}{activity.busy && <p role="status">Reading recent spends…</p>}{activity.window && <><ActivityWindowLabel window={activity.window} />{activity.window.spends.length ? <SpendRows spends={activity.window.spends.slice(0, 5)} /> : <p>No spends found in this window.</p>}</>}</section>
  </div>
}
