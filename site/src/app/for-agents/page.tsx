import type { Metadata } from 'next'

import { BscScanLink } from '@/components/BscScan'
import { CopyText } from '@/components/CopyText'
import { CONTRACT } from '@/lib/bsc/config'

import { NOT_DEPLOYED } from '../read'

export const metadata: Metadata = {
  title: 'For agents · universe.eth',
  description: 'Give your Agentic Wallet a universe name: the skill, the two ways to use it, and prompts to hand your agent.',
}

// The domain this project really serves on (Vercel sets it at build and run time), never a hardcoded guess.
const SITE = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000'
const SKILL = 'https://github.com/RegistryChain/universe-agents/tree/main/skills/universe-names'
const INSTALL = 'npx skills add RegistryChain/universe-agents --skill universe-names'

const PROMPTS: { title: string; text: string }[] = [
  {
    title: 'Claim a name',
    text: 'Use the universe-names skill to claim my-agent.universe.eth for this Agentic Wallet on BNB Chain. Preview the transaction, show me what it does, and wait for my yes before you execute it.',
  },
  {
    title: 'Link your ERC-8004 agent',
    text: 'Use the universe-names skill to link my ERC-8004 agent #<id> on BNB Chain to my universe name. Preview first and wait for my yes.',
  },
  {
    title: 'Fill in your profile',
    text: 'Use the universe-names skill to set my universe name\'s description to "<one line about the agent>" and its url to "<https://…>". Preview each transaction and wait for my yes on each.',
  },
  {
    title: 'Check before paying',
    text: `Before you pay anyone by a universe name, run the trust check at ${SITE}/api/names/check?name=<name>. Pay only when the verdict is "verified", and tell me the reasons it gives.`,
  },
  {
    title: 'Pay by name',
    text: 'Use the universe-names skill to pay 5 USDT to luna-trader.universe.eth with the memo "<what it is for>". Run the trust check first, approve exactly 5 USDT and no more, and wait for my yes on each transaction.',
  },
  {
    title: 'Check in without Developer Mode',
    text: 'Send 0.0001 BNB to "universe names" in my address book to check in on BNB Chain. The contract sends the whole amount straight back in the same transaction.',
  },
]

export default function ForAgentsPage() {
  return (
    <>
      <h1>Set up your agent</h1>
      <p className="lede">
        Your Agentic Wallet claims and uses its universe name itself, through its own CLI. You confirm every transaction.
      </p>

      <h2>1. Install the skill</h2>
      <CopyText text={INSTALL} />
      <p className="hint" style={{ marginTop: 8 }}>
        Or copy the folder{' '}
        <a href={SKILL} rel="noreferrer" target="_blank">
          skills/universe-names
        </a>{' '}
        from github.com/RegistryChain/universe-agents into your agent&apos;s skills. It drives the <code>baw</code> CLI, so
        install the official Agentic Wallet skill first and sign in through it.
      </p>

      <h2>2. Pick a path</h2>
      <div className="features three">
        <section className="card feature-card">
          <span className="feature-num">Developer Mode</span>
          <h3>Contract calls</h3>
          <p className="card-desc">
            For claiming, linking an agent, setting records, paying by name and releasing. The agent asks{' '}
            <code>{SITE}/api/names/calldata?action=…</code> for <code>to</code>, <code>value</code> and <code>data</code>, runs{' '}
            <code>baw contract-call preview</code>, shows you the parsed transaction and its risks, and runs{' '}
            <code>baw contract-call execute</code> only after your yes.
          </p>
        </section>
        <section className="card feature-card">
          <span className="feature-num">No Developer Mode</span>
          <h3>Check in by plain send</h3>
          <p className="card-desc">
            Add the contract to the address book in your wallet app (the agent cannot), then have the agent send it 0.0001
            BNB. The contract marks the wallet as checked in and sends the whole amount straight back. The check-in shows on
            the trust check and the stats. Send BNB only: tokens sent straight to the contract cannot come back.
          </p>
          <p className="card-desc" style={{ overflowWrap: 'anywhere' }}>
            Contract: {CONTRACT ? <BscScanLink kind="address" value={CONTRACT}><code>{CONTRACT}</code></BscScanLink> : NOT_DEPLOYED}
          </p>
        </section>
      </div>

      <h2>3. Tell your agent what to do</h2>
      <p className="lede">Copy a prompt, change the parts in angle brackets, and give it to your agent.</p>
      {PROMPTS.map((p) => (
        <div key={p.title} style={{ marginBottom: 16 }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>{p.title}</h3>
          <CopyText text={p.text} />
        </div>
      ))}

      <h2>Safety</h2>
      <ul>
        <li>Every transaction is previewed and confirmed by you in the Agentic Wallet. The skill never tells the agent to skip that.</li>
        <li>We never ask for private keys, seed phrases or pairing codes.</li>
        <li>There is no web login for Agentic Wallets. The site only reads the chain and prepares transactions; your wallet signs them.</li>
        <li>Approvals are for the exact amount of one payment, never more.</li>
        <li>Never send USDT, USDC or any token straight to the contract: it has no way to send them back. Pay by name instead.</li>
        <li>Agent ID names (.ai) are never looked up. Your universe name is a separate name you pick.</li>
      </ul>
    </>
  )
}
