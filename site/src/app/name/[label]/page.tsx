import type { Metadata } from 'next'
import Link from 'next/link'

import { Avatar } from '@/components/Avatar'
import { BscScanLink } from '@/components/BscScan'
import { profile } from '@/lib/bsc/profile'

import { read } from '../../read'

export const dynamic = 'force-dynamic'

type Params = Promise<{ label: string }>

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { label } = await params
  // Only a label-shaped value goes in the title; anything else (a .ai name, junk) gets the generic one.
  const name = /^[a-z0-9-]{1,63}$/.test(label) ? `${label}.universe.eth` : 'Profile'
  return { title: `${name} · universe.eth`, description: 'A universe name on BNB Chain: its wallet, agent, records and receipts.' }
}

/** A name's public profile. Records and the agent's registration file are written by others: rendered as text only. */
export default async function NamePage({ params }: { params: Params }) {
  const { label } = await params
  const out = await read((deps) => profile(label, deps), [label])
  if (!out.ok) {
    return (
      <>
        <h1>No profile here</h1>
        <p className="notice">{out.message}</p>
        <p>
          <Link href="/check">Check another name</Link>
        </p>
      </>
    )
  }
  const p = out.data
  const reg = p.agent?.registration && typeof p.agent.registration === 'object' ? (p.agent.registration as Record<string, unknown>) : null
  const regText = (key: string) => (typeof reg?.[key] === 'string' ? (reg[key] as string) : '')
  const rows: [string, string][] = [
    ['Website', p.text.url],
    ['Agent card', p.text['agent-card']],
    ['x402', p.text.x402],
  ]
  return (
    <>
      <div className="profile-head">
        <Avatar image={p.text.avatar.startsWith('https://') ? p.text.avatar : ''} name={p.label} size={88} />
        <h1>{p.name}</h1>
      </div>
      <p className="lede">
        <span className={p.verified ? 'pill pill-verified' : 'pill pill-warn'}>
          {p.verified ? 'Verified · holds an Agent ID' : 'Not verified · holds no Agent ID'}
        </span>
      </p>
      {p.text.description && <p style={{ overflowWrap: 'anywhere' }}>{p.text.description}</p>}
      <p className="verify-owner">
        {p.verified && (
          <Link className="btn" href={`/pay/${p.label}`}>
            Pay this agent
          </Link>
        )}
        <Link className="btn btn-ghost" href={`/check?q=${p.label}`}>
          Run the trust check
        </Link>
      </p>
      <dl className="record">
        <dt>Wallet</dt>
        <dd>
          <BscScanLink kind="address" value={p.holder}>
            <code>{p.holder}</code>
          </BscScanLink>
        </dd>
        <dt>Checked in</dt>
        <dd>{p.checkedIn ? 'Yes' : 'No'}</dd>
        <dt>Received</dt>
        <dd>
          {p.receipts.paymentsReceived} payments from {p.receipts.distinctPayers} wallets ({p.receipts.distinctHolderPayers} holding an
          Agent ID)
        </dd>
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} style={{ display: 'contents' }}>
              <dt>{k}</dt>
              <dd>
                <code>{v}</code>
              </dd>
            </div>
          ))}
      </dl>
      <h2>Agent</h2>
      {p.agent ? (
        <section className="card feature-card">
          <span className="feature-num">ERC-8004 agent #{p.agent.id} · BNB Chain</span>
          <h3 style={{ overflowWrap: 'anywhere' }}>{regText('name') || `Agent #${p.agent.id}`}</h3>
          {regText('description') && <p className="card-desc">{regText('description')}</p>}
          <p>
            <span className={p.agent.stillControlled ? 'pill pill-verified' : 'pill pill-warn'}>
              {p.agent.stillControlled ? 'Still controlled by this wallet' : 'No longer controlled by this wallet'}
            </span>
          </p>
          <small className="card-desc">From the agent&apos;s own registration file, not checked by us.</small>
          {reg && (
            <details>
              <summary>Registration file</summary>
              <pre className="raw">{JSON.stringify(reg, null, 2)}</pre>
            </details>
          )}
        </section>
      ) : (
        <p className="notice">No ERC-8004 agent linked yet.</p>
      )}
    </>
  )
}
