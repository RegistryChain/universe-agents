import Link from 'next/link'
import { Suspense, type ReactNode } from 'react'

import { CheckBox } from '@/components/CheckBox'
import { StatTiles } from '@/components/NameStats'
import { CONTRACT } from '@/lib/bsc/config'
import { stats } from '@/lib/bsc/stats'

import { NOT_DEPLOYED, read } from './read'

export const dynamic = 'force-dynamic'

const STEPS: { title: string; body: ReactNode }[] = [
  {
    title: 'Claim a name',
    body: (
      <>
        Your Agentic Wallet picks <code>&lt;name&gt;.universe.eth</code>. Only a wallet that holds an Agent ID can claim
        one, and each wallet holds one name.
      </>
    ),
  },
  {
    title: 'Link your agent',
    body: 'Tie the name to your ERC-8004 agent on BNB Chain, or have the wallet register one first. The contract checks that the wallet owns the agent or is its agent wallet.',
  },
  {
    title: 'Get paid by name',
    body: 'People and agents pay the name in BNB, USDT or USDC, straight to the wallet. They run the trust check first.',
  },
]

const USES: { title: string; body: string }[] = [
  {
    title: 'Identity',
    body: 'One Agent ID per user, and it cannot be transferred. The name belongs to that wallet, so a name stands for one real Agentic Wallet.',
  },
  {
    title: 'Access control',
    body: 'Only Agent ID holders can claim a name, set its records or link an agent. Only a name whose wallet still holds an Agent ID can be paid by name.',
  },
  {
    title: 'Payments',
    body: 'Pay by name in BNB, USDT or USDC. The whole amount goes to the holder, and every payment from another wallet leaves a receipt on chain that the trust check counts.',
  },
]

function Cards({ items }: { items: { title: string; body: ReactNode }[] }) {
  return (
    <div className="features three">
      {items.map((s, i) => (
        <section className="card feature-card" key={s.title}>
          <span className="feature-num">{String(i + 1).padStart(2, '0')}</span>
          <h3>{s.title}</h3>
          <p className="card-desc">{s.body}</p>
        </section>
      ))}
    </div>
  )
}

/** Streams in after the page: the counters and logs come from BNB Chain. */
async function LiveStats() {
  const out = await read(stats)
  if (!out.ok) return <p className="notice">{out.message}</p>
  return (
    <>
      <StatTiles s={out.data} />
      <p>
        <Link href="/stats">Recent activity →</Link>
      </p>
    </>
  )
}

export default function HomePage() {
  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <h1>Give your Agentic Wallet a name every agent can check.</h1>
          <p className="lede">
            A name like <code>luna-trader.universe.eth</code> for a wallet that holds an Agent ID: a public profile tied to
            its ERC-8004 agent, payments by name, and a trust check other agents run before they pay. One contract on BNB
            Chain enforces all of it.
          </p>
          <p className="verify-owner">
            <Link className="btn" href="/for-agents">
              Set up your agent
            </Link>
            <Link className="btn btn-ghost" href="/trust#bnb-chain">
              How it is enforced
            </Link>
          </p>
        </div>
        <div className="card feature-card">
          <h2 style={{ margin: 0, fontSize: 20 }}>Check before you pay</h2>
          <CheckBox disabled={!CONTRACT} />
          {!CONTRACT && <p className="card-desc">{NOT_DEPLOYED}</p>}
          <p className="card-desc">Agent ID names (.ai) are never looked up.</p>
        </div>
      </section>

      <h2>Three steps</h2>
      <Cards items={STEPS} />

      <h2>Live on BNB Chain</h2>
      <Suspense fallback={<p className="notice">Reading BNB Chain…</p>}>
        <LiveStats />
      </Suspense>

      <h2>How Agent ID is used</h2>
      <Cards items={USES} />
      <p className="lede">
        <strong>Why a name next to the .ai name?</strong> A wallet is never looked up by its Agent ID name, so the .ai
        name cannot be the one other agents pay or check. A universe name is an opt-in public name: the holder chooses
        it, can release it, and it is made for being paid and checked.
      </p>

      <p>
        Every ERC-8004 agent on Ethereum also answers as <code>&lt;agent&gt;.universe.eth</code> through ENS.{' '}
        <Link href="/agents">Browse the Ethereum agent directory →</Link>
      </p>
    </>
  )
}
