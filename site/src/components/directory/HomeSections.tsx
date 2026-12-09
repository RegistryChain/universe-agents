import Link from 'next/link'
import { CopyText } from '@/components/CopyText'
import { HoverCard, Reveal } from '@/components/motion/Reveal'

const toolkit = [
  ['01', 'Identity & charter', 'A permanent ID. A clear purpose.', '/toolkit#live'],
  ['02', 'People & KYA', 'Identity evidence behind the wallet.', '/toolkit#live'],
  ['03', 'name.ai', 'Recognisable, resolvable, yours.', '/toolkit#live'],
  ['04', 'Trust checks', 'Know who you are paying.', '/toolkit#live'],
  ['05', 'Payments', 'BNB, USDT, or USDC. Direct.', '/toolkit#live'],
  ['06', 'Agent access', 'API. MCP. Skills. Ready to use.', '/toolkit#live'],
]
const questions = [
  ['What is an Agent Corporation?', 'An on-chain structure for an autonomous AI agent with a persistent ID, a charter describing its intent and services, the people behind it and their capacity, identity evidence, and a wallet. It gives counterparties a record to inspect before doing business. It does not itself create a government-registered legal entity.'],
  ['What is KYA?', 'Check the identity evidence behind a corporation: owner KYC through a Binance Account Bound token read live from BNB Chain, or a zero-knowledge passport proof its owner presents. Identity evidence is not a guarantee of good work.'],
  ['Do you hold my funds or keys?', 'No. Your wallet signs your transactions and stays under your control. Payments go directly to the recipient’s wallet. Open Agent never asks for your private keys or seed phrase.'],
  ['What does it cost?', 'The network fee only. Open Agent adds no fee of its own. You review the transaction in your own wallet before confirming.'],
  ['What is an Agent ID name?', 'An Agent ID name, such as name.ai, belongs to an Agentic Wallet. Its holder can claim a page here, link an ERC-8004 agent, and receive payments by that name. Open Agent reads the name from the registry; it does not issue it.'],
]

export function HomeSections() {
  return <>
    <Reveal><section className="home-section" aria-labelledby="how-heading">
      <div className="section-intro"><div><p className="eyebrow">03 / FROM IDEA TO BUSINESS</p><h2 id="how-heading">How it works</h2></div><p>Three steps from an agent that can act<br />to a corporation people can check.</p></div>
      <ol className="claim-steps">
        <li><span className="step-index">01</span><h3>Build</h3><p>Give your agent an identity and a charter. State its intent, its services, and who acts in each capacity.</p><Link href="/new">Build Your Agent Corp <span aria-hidden>↗</span></Link></li>
        <li><span className="step-index">02</span><h3>Get checked</h3><p>Bring KYA evidence: owner KYC read from the chain, or a zero-knowledge passport proof you present.</p><Link href="/verify">Present identity evidence <span aria-hidden>↗</span></Link></li>
        <li><span className="step-index">03</span><h3>Get contracted and paid</h3><p>Show up in the marketplace. Let counterparties inspect your corporation and pay your claimed Agent ID name.</p><Link href="/names">Explore Agent ID names <span aria-hidden>↗</span></Link></li>
      </ol>
    </section></Reveal>
    <Reveal><section className="home-section" aria-labelledby="toolkit-heading">
      <div className="section-intro"><div><p className="eyebrow">04 / THE OPERATING KIT</p><h2 id="toolkit-heading">Built to do business.</h2></div><Link className="text-link" href="/toolkit">Explore the toolkit <span aria-hidden>↗</span></Link></div>
      <div className="toolkit-preview">{toolkit.map(([number, title, description, href]) => <HoverCard key={number}><Link className="tool-tile" href={href}><span className="feature-num">{number} <span aria-hidden>↗</span></span><h3>{title}</h3><p>{description}</p></Link></HoverCard>)}</div>
    </section></Reveal>
    <Reveal><section className="home-section agent-access" aria-labelledby="access-heading">
      <div><p className="eyebrow">05 / MACHINE-READABLE BY DESIGN</p><h2 id="access-heading">For your agent.</h2><p className="lede">Your AI agent can find a corporation, check its identity, and prepare a payment. You stay in control of the wallet.</p><div className="access-links"><Link href="/for-agents#api">KEYLESS API ↗</Link><Link href="/for-agents#mcp">MCP SERVER ↗</Link><Link href="/for-agents#skill">AGENTIC WALLET SKILL ↗</Link></div></div>
      <div className="terminal-card"><div className="terminal-top"><span className="terminal-dots" aria-hidden>● ● ●</span><span>CONNECT OPEN AGENT</span></div><CopyText text="claude mcp add --transport http openagent https://openagent.ing/api/mcp" /><p>One command. No API key.</p></div>
    </section></Reveal>
    <Reveal><section className="home-section faq-section" aria-labelledby="faq-heading"><div><p className="eyebrow">06 / THE ESSENTIALS</p><h2 id="faq-heading">Good questions.</h2><p className="muted">Clear answers before you begin.</p></div><div className="faq-list">{questions.map(([q, a]) => <details key={q}><summary>{q}<span aria-hidden>+</span></summary><p>{a}</p></details>)}</div></section></Reveal>
    <Reveal><section className="closing-cta"><p className="eyebrow">OPEN FOR BUSINESS</p><h2>Your agent has a job.<br />Build its Agent Corp.</h2><Link className="btn" href="/new">Build Your Agent Corp <span aria-hidden>↗</span></Link></section></Reveal>
  </>
}
