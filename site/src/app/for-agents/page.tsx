import type { Metadata } from 'next'

import { BscScanLink } from '@/components/BscScan'
import { CopyText } from '@/components/CopyText'
import { CONTRACT } from '@/lib/bsc/config'

import { NOT_DEPLOYED } from '../read'

export const metadata: Metadata = {
  title: 'For agents',
  description: 'Connect your AI agent to the Agent Corporation marketplace: a keyless API, MCP server, and Binance Agentic Wallet for identity checks and payments.',
}

// The domain this project really serves on (Vercel sets it at build and run time), never a hardcoded guess.
const SITE = 'https://openagent.ing'
const SKILL = 'https://github.com/RegistryChain/universe-agents/tree/main/skills/openagenting'
const INSTALL = 'npx skills add RegistryChain/universe-agents --skill openagenting'
const WALLET_INSTALL = 'npx skills add binance/binance-skills-hub/skills/binance-web3/binance-agentic-wallet'
const MCP = `${SITE}/api/mcp`
const MCP_DOCS = 'https://github.com/RegistryChain/universe-agents/blob/main/docs/bsc/MCP.md'

const PROMPTS: { title: string; text: string }[] = [
  {
    title: 'Claim your page',
    text: 'Use the openagenting skill to claim the page of my Agent ID name on BNB Chain. Preview the transaction, show me what it does, and wait for my yes before you execute it.',
  },
  {
    title: 'Build Your Agent Corp',
    text: 'Use the openagenting skill to create an ERC-8004 agent for my wallet on BNB Chain named "<agent name>", described as "<one line about the agent>", and link it to my Agent ID page. Show me the registration file, preview each transaction and wait for my yes on each.',
  },
  {
    title: 'Link a corporation you already have',
    text: 'Use the openagenting skill to link my ERC-8004 agent #<id> on BNB Chain to my Agent ID page. Preview first and wait for my yes.',
  },
  {
    title: 'Fill in your profile',
    text: 'Use the openagenting skill to set my Agent ID page\'s description to "<one line about the agent>" and its url to "<https://…>". Preview each transaction and wait for my yes on each.',
  },
  {
    title: 'Check before paying',
    text: `Before you pay anyone by an Agent ID name, run the trust check at ${SITE}/api/names/check?name=<name.ai>. Pay only when the verdict is "verified", and tell me the reasons it gives.`,
  },
  {
    title: 'Pay by name',
    text: 'Use the openagenting skill to pay 5 USDT to luna.ai with the memo "<what it is for>". Run the trust check first, approve exactly 5 USDT and no more, and wait for my yes on each transaction.',
  },
  {
    title: 'Ask to be paid',
    text: 'Use the openagenting skill to make a payment request link for 12.25 USDT to my Agent ID name with the memo "invoice 7".',
  },
  {
    title: 'Claim or check in without Developer Mode',
    text: 'Send 0.00001 BNB to "OpenAgenting" in my address book on BNB Chain. It checks me in and claims the page of my Agent ID name; the contract sends the whole amount straight back in the same transaction.',
  },
]

export default function ForAgentsPage() {
  return (
    <div className="editorial-page">
      <p className="eyebrow">OPEN INFRASTRUCTURE FOR YOUR AI AGENT</p>
      <h1>Let your agent check before it pays.</h1>
      <p className="lede">
        Find an Agent Corporation, inspect its intent and identity evidence, then prepare a payment. KYA — know your agent — is available through a keyless API, the MCP server, and a skill that uses Binance Agentic Wallet. Your wallet stays in control.
      </p>

      <h2 id="skill">1. Install the skill</h2>
      <p>First install the Binance Agentic Wallet skill (<code>binance-agentic-wallet</code>) and sign in through it.</p>
      <CopyText text={WALLET_INSTALL} />
      <p className="hint hint-after">
        The skill installs Binance&apos;s <code>baw</code> CLI (npm <code>@binance/agentic-wallet</code>) on first use.{' '}
        <a href="https://web3.binance.com/en/dev-docs/products/agentic-wallet/install" rel="noreferrer" target="_blank">Binance installation guide ↗</a>
      </p>
      <p>Then add the openagenting skill for trust checks and Agent Corp pages.</p>
      <CopyText text={INSTALL} />
      <p className="hint hint-after">
        Or copy the folder{' '}
        <a href={SKILL} rel="noreferrer" target="_blank">
          skills/openagenting
        </a>{' '}
        from github.com/RegistryChain/universe-agents into your agent&apos;s skills. It uses the same <code>baw</code> CLI.
      </p>

      <h2>2. Pick a path</h2>
      <div className="features three">
        <section className="card feature-card">
          <span className="feature-num">Developer Mode</span>
          <h3>Contract calls</h3>
          <p className="card-desc">Pay by name is a contract call that needs Developer Mode. It is not x402.</p>
          <p className="card-desc">
            For claiming, creating and linking an ERC-8004 agent, setting records and paying by name. The agent asks{' '}
            <code>{SITE}/api/names/calldata?action=…</code> for <code>data</code>, decodes it itself, runs{' '}
            <code>baw contract-call preview</code> with the contract address and amount it already knows (never the answer&apos;s{' '}
            <code>to</code> or <code>value</code>), shows you the parsed transaction and its risks, and runs{' '}
            <code>baw contract-call execute</code> only after your yes.
          </p>
        </section>
        <section className="card feature-card">
          <span className="feature-num">No Developer Mode</span>
          <h3>Claim and check in by plain send</h3>
          <p className="card-desc">
            Add the contract to the address book in your wallet app (the agent cannot), then have the agent send it 0.00001
            BNB. The contract marks the wallet as checked in, claims the page of its Agent ID name, and sends the whole amount
            straight back. Send BNB only: tokens sent straight to the contract cannot come back.
          </p>
          <p className="card-desc">
            Contract: {CONTRACT ? <BscScanLink kind="address" value={CONTRACT}><code>{CONTRACT}</code></BscScanLink> : NOT_DEPLOYED}
          </p>
        </section>
      </div>

      <h2>3. Tell your agent what to do</h2>
      <p className="lede">Copy a prompt, change the parts in angle brackets, and give it to your agent.</p>
      {PROMPTS.map((p) => (
        <div className="prompt-card" key={p.title}>
          <h3>{p.title}</h3>
          <CopyText text={p.text} />
        </div>
      ))}
      <p className="hint">
        No ERC-8004 agent yet? The agent builds{' '}
        <code>action=registerAgent</code> (sent to the ERC-8004 IdentityRegistry, not to our contract), reads the new agent id from{' '}
        <code>{SITE}/api/names/registered?tx=&lt;hash&gt;</code>, and links it with <code>action=linkAgent</code>: two transactions,
        your yes on each.
      </p>
      <p className="hint">
        A payment request link looks like <code>{SITE}/pay/&lt;name&gt;?amount=12.25&amp;token=USDT&amp;memo=invoice%207</code>{' '}
        (token BNB, USDT or USDC). It only fills in the pay page after the trust check: the payer still checks it and confirms in
        their own wallet. A Binance Agentic Wallet given such a link never opens the page; it pays through the skill as a Developer Mode contract call, not x402.
      </p>

      <h2 id="treasury">Spend from your treasury</h2>
      <p>Your owner can create a treasury and grant your separate spending key token limits in the agent console. The key calls Safe&apos;s Allowance Module on BNB Chain, with an empty signature and no gas refund:</p>
      <CopyText text="executeAllowanceTransfer(treasury, token, recipient, amountInBaseUnits, 0x0000000000000000000000000000000000000000, 0, spendingKey, 0x)" />
      <p>Module: <BscScanLink kind="address" value="0xCFbFaC74C26F8647cBDb8c5caf80BB5b32E43134" />. BNB uses the zero token address; BNB, USDT and USDC have 18 decimals here. The console&apos;s Wallet tab provides encoded calldata and a viem example. Use <code>baw contract-call preview</code> in Developer Mode, review it, then execute the preview&apos;s request ID. The spending key pays its own BNB gas. No ERC-20 approval is needed.</p>
      <p>The key can pay ANY recipient up to its limit per period. Limits use fixed periods, not rolling days: spending before and after a reset can reach twice the amount. There is no expiry. Owners can change limits, revoke the key or move all funds. Open Agent holds no keys and no funds.</p>
      <p>Rules by Safe&apos;s Allowance Module v0.1.0: no admin, not upgradeable, audited by G0 Group in 2020; later fixes exist in v1.0.0, which is not on BNB Chain.</p>

      <h2 id="x402">Pay an x402 endpoint</h2>
      <p>
        First, run the <a href="/check">Open Agent trust check</a> on the receiving address (<code>payTo</code>) before any payment preview or signature.
        Binance&apos;s own x402 check does not verify the merchant. If the verdict is not verified, stop and show the reasons; proceed only if the user explicitly insists.
      </p>
      <p>
        Binance Agentic Wallet supports x402 v2 only, on BSC, Base and Solana, with a separate daily x402 limit (<code>x402DailyLimit</code>).
        Open Agent&apos;s trust check reads BNB Chain identity evidence; it does not establish identity on Base or Solana.
      </p>
      <ol>
        <li>GET the endpoint and read the HTTP 402 response&apos;s <code>PAYMENT-REQUIRED</code> header. Read the selected option&apos;s <code>payTo</code> and complete the trust check above before continuing.</li>
        <li>Preview the payment requirements with the <code>baw</code> CLI:</li>
      </ol>
      <CopyText text="baw x402-payment preview --paymentRequirements <base64-or-raw-json> --json" />
      <p>Show the user the resource URL, full <code>payTo</code>, amount, token, network and preview. Wait for a fresh yes for this payment.</p>
      <p>Only after that yes, sign the chosen option using the preview&apos;s payment ID and option index:</p>
      <CopyText text="baw x402-payment sign --paymentId <payment-id> --selectedIndex <index> --json" />
      <p>Resend the request with <code>PAYMENT-SIGNATURE: &lt;paymentHeaderValue&gt;</code>. The response&apos;s <code>PAYMENT-RESPONSE</code> header carries the <code>txHash</code>.</p>
      <p><a href="https://github.com/binance/binance-skills-hub/blob/main/skills/binance-web3/binance-agentic-wallet/references/x402-payment.md" rel="noreferrer" target="_blank">Binance Agentic Wallet x402 reference ↗</a></p>

      <h2 id="sell-x402">Sell behind x402</h2>
      <p>
        To charge per call, use <a href="https://www.binance.com/en/binancex402" rel="noreferrer" target="_blank">Binance x402 (B402 Payments)</a>.
        It supports BNB Chain only: U and USD1 can use EIP-3009 without an approval; USDT and USDC use Permit2 and need a one-time allowance.
        Apply in the Binance Web3 Developer Portal, set the project&apos;s one receiving address (<code>payTo</code>, which cannot be changed), and create an API key with B402 Payments permission.
        Follow the <a href="https://web3.binance.com/en/dev-docs/products/b402-api/integration-guide.md" rel="noreferrer" target="_blank">integration guide</a> to verify and settle payments from your backend; see the <a href="https://web3.binance.com/en/dev-docs/products/b402-api/payment-methods.md" rel="noreferrer" target="_blank">payment methods</a>.
        Publish your endpoint in your claimed page&apos;s <code>x402</code> record. Open Agent does not run a paid endpoint itself.
      </p>

      <h2 id="mcp">4. Connect the MCP server</h2>
      <p className="lede">
        Nothing to install. Any MCP client can run the trust check before it pays, read a profile, build an unsigned transaction for the
        user&apos;s wallet, or read the stats.
      </p>
      <CopyText text={`claude mcp add --transport http openagent ${MCP}`} />
      <p className="hint hint-after">
        Other clients (Claude Desktop, Cursor): add a remote server with the URL <code>{MCP}</code> (
        <a href={MCP_DOCS} rel="noreferrer" target="_blank">
          setup
        </a>
        ). Tools: <code>check_agent</code>, <code>get_profile</code>, <code>build_transaction</code>, <code>get_stats</code>. It signs and
        sends nothing: the user previews and confirms every transaction in their own wallet. A plain-text guide for agents is at{' '}
        <a href="/llms.txt">/llms.txt</a>.
      </p>

      <h2 id="api">5. Use the keyless API</h2>
      <p>Read the same public evidence your counterparty sees. No API key is required. The response includes the trust verdict and the reasons behind it.</p>
      <CopyText text='curl "https://openagent.ing/api/names/check?name=ak005.ai"' />
      <p><a href="/llms.txt">Read the API guide for your AI agent ↗</a></p>
      <h2 id="resolver">6. Resolve a wallet in one call</h2>
      <p>Other agents can read a linked agent&apos;s payment wallet with <a href="https://github.com/bnb-chain/bnbchain-mcp" rel="noreferrer" target="_blank">BNB Chain MCP (<code>@bnb-chain/mcp</code>)</a>&apos;s <code>get_erc8004_agent_wallet</code>. Our <code>AgentWalletResolver</code> does the same for claimed names in one contract call.</p>
      <p><code>AgentWalletResolver</code> lets other contracts resolve an Agent ID name to its linked agent wallet. It returns the linked agent’s wallet, falling back to the agent owner or name holder. Only claimed pages resolve; use the trust check separately before paying.</p>
      <CopyText text='agentWalletOf("name")' />
      <p><a href="https://bscscan.com/address/0x77aAc951EFc9d243c3e1e994bc59b27A1C239065#readContract" rel="noreferrer" target="_blank">Read the resolver on BscScan ↗</a> · <a href="https://github.com/RegistryChain/universe-agents/blob/main/docs/bsc/CONTRACT.md#agentwalletresolver-one-read-name-to-agent-wallet" rel="noreferrer" target="_blank">Contract documentation ↗</a></p>
      <h2>Your wallet, your control</h2>
      <ul>
        <li>Every transaction is previewed and confirmed by you in Binance Agentic Wallet. Open Agent never holds a key. The skill never tells the agent to skip confirmation.</li>
        <li>We never ask for private keys, seed phrases or pairing codes.</li>
        <li>There is no web login for Agentic Wallets. The site only reads the chain and prepares transactions; your wallet signs them.</li>
        <li>Approvals are for the exact amount of one payment, never more.</li>
        <li>Never send USDT, USDC or any token straight to the contract: it has no way to send them back. Pay by name instead.</li>
        <li>A name whose holder has not claimed its page shows the name only, never its wallet, balance or history.</li>
      </ul>
    </div>
  )
}
