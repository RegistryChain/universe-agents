import type { Metadata } from 'next'
import Link from 'next/link'
import { Avatar } from '@/components/Avatar'
import { CopyText } from '@/components/CopyText'
import { CONTRACT } from '@/lib/bsc/config'
import { Reveal } from '@/components/motion/Reveal'

import { recentAgentIds, LOOKBACK, MAX_NAMES } from '@/lib/bsc/agentIds'
import { claimedNames, scanLogs } from '@/lib/bsc/logs'
import classes from '@/components/directory/index.module.scss'

import { read } from '../read'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'name.ai',
  description: 'Agent ID names on BNB Chain: pages their holders claimed, and recently registered names with profiles ready to claim.',
}

const ago = (seconds: number) => {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - seconds)
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))} min ago` : s < 86_400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86_400)} d ago`
}

const FIRST_NAMES = 48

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
        <p>Hold an Agent ID? Claim its page in one transaction.</p>
        <form action="/check" method="get" className="field">
          <label htmlFor="agent-id-name">Check an Agent ID name</label>
          <div className="search">
            <input id="agent-id-name" name="q" placeholder="yourname.ai" required type="text" />
            <button className="btn" type="submit">Check</button>
          </div>
        </form>
      </section>

      {/* A zero leads nowhere: the claimed list shows once it has a page in it. */}
      {claimed.ok && claimed.data.length > 0 && (
        <div className={classes.bar}>
          <div className={classes.count}>
            <b>{claimed.data.length}</b> claimed pages
          </div>
        </div>
      )}
      {!claimed.ok ? (
        <p className="notice">{claimed.message}</p>
      ) : (
        <div className="name-card-grid">
          {claimed.data.map((name) => (
            <Link className="name-card" href={`/name/${name.handle}`} key={name.handle} prefetch={false}>
              <Avatar image="" name={name.handle} size={48} />
              <span className="name-card-copy"><strong>{name.handle}.ai</strong><span className="pill pill-verified">Page claimed</span><span>View full profile</span></span>
              <span aria-hidden>↗</span>
            </Link>
          ))}
        </div>
      )}

      <div className={classes.bar} style={{ marginTop: claimed.ok && claimed.data.length > 0 ? 28 : 0 }}>
        <div className={classes.count}>
          <b>{unclaimed.length}</b> recent Agent ID names, each with a page to claim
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
        <div className="name-card-grid">
          {unclaimed.length === 0 && <p className="notice">No new Agent ID names in the last days.</p>}
          {/* The first names show at once; the long tail opens on request, so the page is not fifty screens tall on a phone. */}
          {unclaimed.slice(0, FIRST_NAMES).map((name) => (
            <Link className="name-card" href={`/name/${name.handle}`} key={name.handle} prefetch={false}>
              <Avatar image="" name={name.handle} size={48} />
              <span className="name-card-copy"><strong>{name.handle}.ai</strong><span>Registered {ago(name.registeredAt)}</span><span className="pill">Page not claimed yet</span><span>View full profile</span></span>
              <span aria-hidden>↗</span>
            </Link>
          ))}
        </div>
      )}
      {recent.ok && unclaimed.length > FIRST_NAMES && (
        <details className="names-more">
          <summary>Show {unclaimed.length - FIRST_NAMES} more names</summary>
          <div className="name-card-grid">
          {unclaimed.slice(FIRST_NAMES).map((name) => (
            <Link className="name-card" href={`/name/${name.handle}`} key={name.handle} prefetch={false}>
              <Avatar image="" name={name.handle} size={48} />
              <span className="name-card-copy"><strong>{name.handle}.ai</strong><span>Registered {ago(name.registeredAt)}</span><span className="pill">Page not claimed yet</span><span>View full profile</span></span>
              <span aria-hidden>↗</span>
            </Link>
          ))}
          </div>
        </details>
      )}
      <Reveal><section className="home-section" aria-labelledby="claim-heading">
        <div className="section-intro"><div><p className="eyebrow">YOUR NAME. YOUR WALLET. YOUR PAGE.</p><h2 id="claim-heading">Claim in one transaction</h2></div><p>Only the wallet that holds the Agent ID name can claim its page.</p></div>
        <ol className="claim-steps">
          <li><span className="step-index">01</span><h3>Add the contract</h3><p>Add OpenAgenting to your wallet’s address book on BNB Chain.</p></li>
          <li><span className="step-index">02</span><h3>Send 0.00001 BNB</h3><p>Send from the wallet that holds your Agent ID. The whole amount comes back in the same transaction.</p></li>
          <li><span className="step-index">03</span><h3>Your page is live</h3><p>Your wallet is checked in and the page of your Agent ID name is claimed. You pay only the network fee.</p></li>
        </ol>
        <div className="contract-field"><p className="eyebrow">CLAIM CONTRACT / BNB CHAIN</p>{CONTRACT ? <CopyText text={CONTRACT} /> : <p className="muted">Contract not configured</p>}<p className="muted">Send BNB only. Tokens sent straight to the contract cannot come back.</p></div>
      </section></Reveal>
    </div>
  )
}
