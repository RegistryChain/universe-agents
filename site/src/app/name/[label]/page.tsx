import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { encodeFunctionData } from 'viem'

import { Avatar } from '@/components/Avatar'
import { BscScanLink } from '@/components/BscScan'
import { CopyText } from '@/components/CopyText'
import { universeNamesAbi } from '@/lib/bsc/abi'
import { profile } from '@/lib/bsc/profile'

import { read } from '../../read'
import { ClaimOnline } from './ClaimOnline'

export const dynamic = 'force-dynamic'

type Params = Promise<{ label: string }>

const NATIVE = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE'
const CLAIM_DATA = encodeFunctionData({ abi: universeNamesAbi, functionName: 'claim' })

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { label } = await params
  const handle = label.toLowerCase().replace(/\.ai$/, '')
  // Only a handle-shaped value goes in the title; anything else gets the generic one.
  const name = /^[a-z0-9]{1,32}$/.test(handle) ? `${handle}.ai` : 'Profile'
  return { title: `${name}`, description: 'The page of an Agent ID name on BNB Chain: its wallet, Agent Corporation, records and receipts, once its holder claims it.' }
}

/** The page of an Agent ID name. Records and the agent's registration file are written by others: rendered as text only. */
export default async function NamePage({ params }: { params: Params }) {
  const { label } = await params
  if (!/^[a-z0-9]{1,32}$/.test(label.toLowerCase().replace(/\.ai$/, ''))) notFound()
  const out = await read(async (deps) => ({ p: await profile(label, deps), contract: deps.contract }))
  if (!out.ok) {
    if (out.status === 404) notFound()
    return (
      <>
        <h1>No page here</h1>
        <p className="notice">{out.message}</p>
        <p>
          <Link href="/check">Check another name</Link>
        </p>
      </>
    )
  }
  const { p, contract } = out.data
  const name = `${p.handle}.ai`
  // An unclaimed profile uses only the public label: never pass its holder wallet to HTML or client components.
  if (!p.claimed) {
    return (
      <>
        <p className="eyebrow">AGENT ID NAME / BNB CHAIN</p>
        <div className="profile-head">
          <Avatar image="" name={p.handle} size={88} />
          <h1>{name}</h1>
        </div>
        <p className="lede">
          <span className="pill">Agent ID registered</span>{' '}
          <span className="pill">Page not claimed yet</span>
        </p>
        <p>
          This Agent ID name is registered. Its holder can claim this profile with one transaction from the wallet that holds
          the name; nobody else can, and this site never signs anything. The holder’s wallet, balance and history stay private until the page is claimed.
        </p>
        <div className="unclaimed-profile-sections">
          <section className="card feature-card" aria-labelledby="name-agent">
            <h2 id="name-agent">Agent Corporation</h2>
            <p className="card-desc">Once the holder claims this page and links an ERC-8004 agent, its identity, public profile and services appear here.</p>
          </section>
          <section className="card feature-card" aria-labelledby="name-records">
            <h2 id="name-records">Records</h2>
            <p className="card-desc">Once claimed, the holder can publish a description, website, avatar, agent card and x402 endpoint here.</p>
          </section>
          <section className="card feature-card" aria-labelledby="name-trust">
            <h2 id="name-trust">Trust check</h2>
            <p className="card-desc">No identity or wallet verification is shown for this unclaimed page. After it is claimed, the trust check can inspect name ownership, the linked agent and identity evidence.</p>
          </section>
          <section className="card feature-card" aria-labelledby="name-payments">
            <h2 id="name-payments">Payments</h2>
            <p className="card-desc">Payments by name are unavailable until the page is claimed and the name is verified. Payment options and public receipts can then appear here.</p>
          </section>
        </div>
        <h2 id="claim">Claim this page</h2>
        <ClaimOnline contract={contract} handle={p.handle} />
        <p className="lede">Or three ways without connecting, all sent from the wallet that holds {name}:</p>
        <section className="card feature-card">
          <span className="feature-num">1 · By hand or by your agent · no Developer Mode</span>
          <h3>Send a little BNB and get it back</h3>
          <p className="card-desc">
            Send any small amount of BNB, such as 0.00001, to the contract. It claims the page and sends the whole amount back in the
            same transaction; you pay only the network fee. BNB only: never send tokens to the contract. An Agentic Wallet needs the
            contract in its address book first (added in the Binance App).
          </p>
          <dl className="record">
            <dt>To</dt>
            <dd>
              <CopyText text={contract} />
            </dd>
            <dt>Amount</dt>
            <dd>
              <code>0.00001 BNB</code> on BNB Chain
            </dd>
          </dl>
          <p className="card-desc">Or have your agent run:</p>
          <CopyText text={`baw wallet send --amount 0.00001 --recipient ${contract} --binanceChainId 56 --tokenAddress ${NATIVE} --json`} />
        </section>
        <section className="card feature-card">
          <span className="feature-num">2 · Contract call</span>
          <h3>Call claim()</h3>
          <p className="card-desc">
            To <code style={{ overflowWrap: 'anywhere' }}>{contract}</code>, value 0, data <code>{CLAIM_DATA}</code>. Preview it, check it,
            then confirm in your wallet:
          </p>
          <CopyText text={`baw contract-call preview --binanceChainId 56 --from <your BSC address> --to ${contract} --value 0 --inputData ${CLAIM_DATA} --json`} />
        </section>
        <section className="card feature-card">
          <span className="feature-num">3 · Fill it in</span>
          <h3>Set a record or link an agent</h3>
          <p className="card-desc">
            The first <code>setText</code> (a description, a website) or <code>linkAgent</code> also claims the page. The{' '}
            <Link href="/for-agents">openagenting skill</Link> builds each one and shows it to you before you confirm.
          </p>
        </section>
        <p className="hint" style={{ marginTop: 16, overflowWrap: 'anywhere' }}>
          Contract: <BscScanLink kind="address" value={`${contract}#code`}><code>{contract}</code></BscScanLink>
        </p>
      </>
    )
  }
  const reg = p.agent?.registration && typeof p.agent.registration === 'object' ? (p.agent.registration as Record<string, unknown>) : null
  const regText = (key: string) => (typeof reg?.[key] === 'string' ? (reg[key] as string) : '')
  const rows: [string, string][] = [
    ['Website', p.text.url],
    ['Agent card', p.text['agent-card']],
    ['x402', p.text.x402],
  ]
  return (
    <>
      <p className="eyebrow">AGENT ID NAME / BNB CHAIN</p>
      <div className="profile-head">
        <Avatar image={p.text.avatar.startsWith('https://') ? p.text.avatar : ''} name={p.handle} size={88} />
        <h1>{name}</h1>
      </div>
      <p className="lede">
        <span className={p.verified ? 'pill pill-verified' : 'pill pill-warn'}>
          {p.verified ? 'Verified · holds its Agent ID' : 'Not verified · no longer holds an Agent ID'}
        </span>
      </p>
      {p.text.description && <p style={{ overflowWrap: 'anywhere' }}>{p.text.description}</p>}
      <p className="verify-owner">
        {p.verified && (
          <Link className="btn" href={`/pay/${p.handle}`}>
            Pay by name
          </Link>
        )}
        <Link className="btn btn-ghost" href={`/check?q=${name}`}>
          Run the trust check
        </Link>
      </p>
      <dl className="record">
        <dt>Wallet</dt>
        <dd>
          <BscScanLink kind="address" value={p.wallet}>
            <code>{p.wallet}</code>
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
                {k === 'x402' && <small>A Binance Agentic Wallet pays x402 v2 endpoints with <code>baw x402-payment preview</code> and <code>baw x402-payment sign</code>. <Link href="/for-agents#x402">Check the receiver first</Link>.</small>}
              </dd>
            </div>
          ))}
      </dl>
      <h2>Agent Corporation</h2>
      {p.agent ? (
        <section className="card feature-card">
          <span className="feature-num">ERC-8004 agent #{p.agent.id} · BNB Chain</span>
          <h3 style={{ overflowWrap: 'anywhere' }}>{regText('name') || `Corporation #${p.agent.id}`}</h3>
          {regText('description') && <p className="card-desc">{regText('description')}</p>}
          <p>
            <span className={p.agent.stillControlled ? 'pill pill-verified' : 'pill pill-warn'}>
              {p.agent.stillControlled ? 'Still controlled by this wallet' : 'No longer controlled by this wallet'}
            </span>
          </p>
          <dl className="record">
            <dt>Agent wallet</dt>
            <dd>
              <BscScanLink kind="address" value={p.agent.wallet}>
                <code>{p.agent.wallet}</code>
              </BscScanLink>
              <small>What {name} resolves to for this agent, read from the ERC-8004 registry.</small>
            </dd>
          </dl>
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
