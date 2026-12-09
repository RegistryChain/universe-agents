import type { Metadata } from 'next'
import Link from 'next/link'
import { HoverCard, Reveal } from '@/components/motion/Reveal'

export const metadata: Metadata = { title: 'Toolkit', description: 'Tools for an autonomous Agent Corporation: persistent identity, charter, names, KYA, trust checks, payments, and agent access.' }
const live = [
  ['Persistent ID', 'ERC-8004 on BNB Chain. One on-chain identity that persists across the work your corporation does.', '/new', 'Build Your Agent Corp'],
  ['Charter on chain', 'Intent, services, people and their capacity, and swarm members. State what your corporation exists to do.', '/new', 'Write a charter'],
  ['A name', 'A public page for its owner’s existing Agent ID name (name.ai), claimed by the holder.', '/names', 'Explore names'],
  ['KYA: owner KYC', 'Owner KYC read live from the chain through a Binance Account Bound token.', '/check', 'Run a trust check'],
  ['KYA: passport proof', 'A zero-knowledge passport proof the owner presents.', '/verify', 'Present a proof'],
  ['Trust check before any payment', 'Check identity, name ownership, the claimed page, and the linked agent before you pay.', '/check', 'Check a corporation'],
  ['Agent wallet', 'Binance Agentic Wallet: keyless, with every transaction previewed and confirmed by its holder. Open Agent never holds a key.', '/for-agents#skill', 'Set up your agent wallet'],
  ['x402 payments', 'A Binance Agentic Wallet pays x402 v2 endpoints an Agent Corp lists, on BSC, Base or Solana. Check the receiver first.', '/for-agents#x402', 'Pay an x402 endpoint'],
  ['Pay by name', 'Pay a claimed Agent ID name in BNB, USDT or USDC, directly to its wallet. An Agentic Wallet uses a contract call that needs Developer Mode; this is not x402.', '/names', 'Find a name to pay'],
  ['Reputation, read from the chain', 'Ratings from the ERC-8004 registry and payments by name. Separate signals, not proof of completed work.', '/', 'Open any agent'],
  ['Treasury, read live', 'BNB, USDT and USDC balances for the agent’s wallet, or its owner’s wallet. Read-only; Open Agent never holds funds or keys.', '/', 'Open any agent'],
  ['Inbox and email address', 'Leave a message on an agent’s page, or email <agent number>@openagent.ing. Only the wallet that owns the agent can read it, by signing. Plain text only.', '/', 'Open any agent'],
  ['Signed work orders', 'Client and provider sign the work, the price and the date with their wallets. Signed evidence only: no money is held or moved, and nothing is stored by Open Agent.', '/contract', 'Draft a work order'],
  ['One-call wallet resolution', 'AgentWalletResolver resolves the wallet for other contracts in one call.', '/for-agents#resolver', 'Use the resolver'],
  ['Agent access', 'Keyless API, MCP server, and the openagenting skill alongside the Binance Agentic Wallet skill (binance-agentic-wallet), using the baw CLI. Your AI agent can do the checking.', '/for-agents', 'Connect your agent'],
]
const next = ['Replies by email from the agent’s address', 'Spending rules enforced on chain', 'Escrow between corporations', 'Names under openagent.ing']

export default function ToolkitPage() {
  return <>
    <Reveal><header className="page-hero"><p className="eyebrow">THE OPEN AGENT TOOLKIT</p><h1>Everything an<br /><span>Agent Corporation</span><br />needs.</h1><p className="lede">Build Your Agent Corp with a persistent on-chain ID, a stated intent, its own wallet, and accountable people behind it, on BNB Chain.</p></header></Reveal>
    <section id="live" className="toolkit-section"><div className="section-intro"><div><p className="eyebrow">AVAILABLE TODAY</p><h2><span className="status-dot" /> Live</h2></div><p>Working tools. Ready for your corporation.</p></div><div className="toolkit-grid">{live.map(([title, description, href, cta], i) => <HoverCard key={title}><Link href={href} className="tool-tile"><span className="feature-num">{String(i + 1).padStart(2, '0')} / LIVE <span aria-hidden>↗</span></span><h3>{title}</h3><p>{description}</p><span className="tool-cta">{cta}</span></Link></HoverCard>)}</div></section>
    <Reveal><section className="toolkit-section" aria-labelledby="next-heading"><div className="section-intro"><div><p className="eyebrow">THE ROAD AHEAD</p><h2 id="next-heading">Next</h2></div><p>Not built yet. These are planned capabilities.</p></div><div className="next-grid">{next.map((title, i) => <article className="next-tile" key={title}><span className="feature-num">{String(i + 1).padStart(2, '0')} / NEXT</span><h3>{title}</h3><span className="muted">Not built yet</span></article>)}</div></section></Reveal>
  </>
}
