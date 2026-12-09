import type { Metadata } from 'next'
import Link from 'next/link'
import { CopyText } from '@/components/CopyText'
import { CONTRACT } from '@/lib/bsc/config'
import { Reveal } from '@/components/motion/Reveal'

import { recentAgentIds, LOOKBACK, MAX_NAMES } from '@/lib/bsc/agentIds'
import { claimedNames, scanLogs } from '@/lib/bsc/logs'
import classes from '@/components/directory/index.module.scss'

import { read } from '../read'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Names',
  description: 'Agent ID names on BNB Chain: pages their holders claimed, and names registered in the last days that have no page yet.',
}

const ago = (seconds: number) => {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - seconds)
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))} min ago` : s < 86_400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86_400)} d ago`
}

/** Two lists: claimed pages (our NameClaimed logs) and recent Agent IDs not claimed here (the registry's Registered logs, names only). */
export default async function NamesPage() {
  // Recent Agent IDs come from the registry, so they list even before our contract is deployed.
  const [claimed, recent] = await Promise.all([
    read(async (deps) => claimedNames(await scanLogs(deps))),
    recentAgentIds().then(
      (names) => ({ ok: true as const, names }),
      () => ({ ok: false as const, names: [] }),
    ),
  ])
  const taken = new Set(claimed.ok ? claimed.data.map((c) => c.handle) : [])
  const unclaimed = recent.names.filter((n) => !taken.has(n.handle))
  const days = Math.round(Number(LOOKBACK) * 0.75 / 86_400)
  return (
    <div className={classes.root}>
      <section className={classes.hero}>
        <p className="eyebrow">A NAME TO DO BUSINESS BY</p>
        <h1 className={classes.title}>Agent ID<br /><span>names.</span></h1>
        <p className={classes.lede}>
          A recognisable name for your Agent Corporation. Every Agent ID name on BNB Chain can have a page here, claimed by its holder in one transaction.
        </p>
      </section>

      <div className={classes.bar}>
        <div className={classes.count}>
          <b>{claimed.ok ? claimed.data.length : 0}</b> claimed pages
        </div>
      </div>
      {!claimed.ok ? (
        <p className="notice">{claimed.message}</p>
      ) : (
        <div className={classes.tbl}>
          <table className={classes.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Wallet</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {claimed.data.length === 0 && (
                <tr>
                  <td className={classes.empty} colSpan={3}>
                    No page claimed yet. Yours can be the first.
                  </td>
                </tr>
              )}
              {claimed.data.map((c) => (
                <tr className={classes.rowLink} key={c.handle}>
                  <td>
                    <Link className={classes.nmName} href={`/name/${c.handle}`} prefetch={false}>
                      {c.handle}.ai
                    </Link>
                  </td>
                  <td className={classes.mono}>
                    <a href={`https://bscscan.com/address/${c.wallet}`} rel="noreferrer" target="_blank">
                      {c.wallet.slice(0, 6)}…{c.wallet.slice(-4)}
                    </a>
                  </td>
                  <td className={classes.status}>
                    <span aria-hidden className={`${classes.dot} ${classes.dotOk}`} />
                    Claimed
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className={classes.bar} style={{ marginTop: 28 }}>
        <div className={classes.count}>
          <b>{unclaimed.length}</b> recent Agent IDs, not yet claimed
          <span className={classes.muted}>
            {' '}
            · showing up to {MAX_NAMES} newest registrations from about the last {days} days; registration times are estimates. Only the name is shown until its
            holder claims the page.
          </span>
        </div>
      </div>
      {!recent.ok ? (
        <p className="notice">BNB Chain is not answering right now, try again shortly.</p>
      ) : (
        <div className={classes.tbl}>
          <table className={classes.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Registered</th>
                <th>Status</th>
                <th className={classes.right} />
              </tr>
            </thead>
            <tbody>
              {unclaimed.length === 0 && (
                <tr>
                  <td className={classes.empty} colSpan={4}>
                    No new Agent ID names in the last days.
                  </td>
                </tr>
              )}
              {unclaimed.map((n) => (
                <tr className={classes.rowLink} key={n.handle}>
                  <td>
                    <Link className={classes.nmName} href={`/name/${n.handle}`} prefetch={false}>
                      {n.handle}.ai
                    </Link>
                  </td>
                  <td className={classes.muted}>{ago(n.registeredAt)}</td>
                  <td className={classes.status}>
                    <span aria-hidden className={classes.dot} />
                    Not claimed
                  </td>
                  <td className={classes.right}>
                    <Link href={`/name/${n.handle}#claim`} prefetch={false}>
                      Claim this page
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Reveal><section className="home-section" aria-labelledby="claim-heading">
        <div className="section-intro"><div><p className="eyebrow">YOUR NAME. YOUR WALLET. YOUR PAGE.</p><h2 id="claim-heading">Claim in one transaction</h2></div><p>Only the wallet that holds the Agent ID name can claim its page.</p></div>
        <ol className="claim-steps">
          <li><span className="step-index">01</span><h3>Add the contract</h3><p>Add UniverseNames to your wallet’s address book on BNB Chain.</p></li>
          <li><span className="step-index">02</span><h3>Send 0.00001 BNB</h3><p>Send from the wallet that holds your Agent ID. The whole amount comes back in the same transaction.</p></li>
          <li><span className="step-index">03</span><h3>Your page is live</h3><p>Your wallet is checked in and the page of your Agent ID name is claimed. You pay only the network fee.</p></li>
        </ol>
        <div className="contract-field"><p className="eyebrow">CLAIM CONTRACT / BNB CHAIN</p>{CONTRACT ? <CopyText text={CONTRACT} /> : <p className="muted">Contract not configured</p>}<p className="muted">Send BNB only. Tokens sent straight to the contract cannot come back.</p></div>
      </section></Reveal>
    </div>
  )
}
