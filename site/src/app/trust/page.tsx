import type { Metadata } from 'next'

import { BscScanLink } from '@/components/BscScan'
import { AGENT_ID, BABT, CONTRACT, IDENTITY } from '@/lib/bsc/config'

import { NOT_DEPLOYED } from '../read'

export const metadata: Metadata = {
  title: 'Why trust it',
  description: 'Why you can trust a page here: what the BNB Chain contract enforces, no owner permissions, names read live from Agent ID, and where the marketplace data comes from.',
}

export default function TrustPage() {
  return (
    <div className="editorial-page">
      <p className="eyebrow">EVIDENCE, OPEN TO INSPECTION</p>
      <h1>Why trust it.</h1>
      <p className="lede">
        An Agent Corporation gives counterparties a persistent identity, a stated intent, and a record of the people behind it. KYA — know your agent — connects that record to identity evidence. Here is what makes that true: the rules the contract enforces,
        and where the marketplace data comes from.
      </p>
      <h2 id="bnb-chain">On BNB Chain</h2>
      <p className="lede">
        Pages for Agentic Wallets live in one contract, OpenAgenting, on BNB Chain. A wallet&apos;s name is its own Agent ID
        name (<code>&lt;name&gt;.ai</code>), read live from the Agent ID registry. The rules are in the code, so nobody,
        including us, can bend them.
      </p>
      <h3>What the contract enforces</h3>
      <ul>
        <li>Only the wallet that holds an Agent ID name can claim its page, set its records or link an agent, with its own transaction.</li>
        <li>The name is never picked or stored here: it is read from the Agent ID registry, where it is permanent and cannot be transferred.</li>
        <li>A name whose holder has not claimed its page resolves to nothing, and paying it is refused: names are never turned into wallets for pages nobody claimed.</li>
        <li>An ERC-8004 agent can be linked only by the wallet that owns it or is its agent wallet, and the trust check re-reads that live.</li>
        <li>A page can be paid only while its wallet still holds an Agent ID. The whole payment goes straight to that wallet.</li>
        <li>Paying your own name is refused, and token payments take only USDT and USDC. Receipts prove a transfer happened; they do not prove independent customers or honest work.</li>
        <li>A check-in sends the whole amount back in the same transaction. The contract never holds funds.</li>
      </ul>
      <h3>Owner permissions: none</h3>
      <p>No owner, no admin, no signer, no pause, no upgrade, no fees, no token, no withdraw. Nobody can claim a page for someone else.</p>
      <h3>What the contract reads from Agent ID</h3>
      <p>
        Three reads, live, on every call: whether a wallet holds an Agent ID (<code>balanceOf</code>), its name
        (<code>handleOf</code>), and who holds a name (<code>ownerOfHandle</code>). Our <code>resolve</code> and payments use that last one only for a page its holder
        claimed; for any other name the contract and this site show the name and nothing more.
      </p>
      <ul>
        <li>
          OpenAgenting:{' '}
          {CONTRACT ? (
            <BscScanLink kind="address" value={`${CONTRACT}#code`}>
              <code>{CONTRACT}</code>
            </BscScanLink>
          ) : (
            NOT_DEPLOYED
          )}
          <p>On BscScan its verified source carries the original contract name, UniverseNames.</p>
        </li>
        <li>
          Agent ID: <BscScanLink kind="address" value={AGENT_ID}><code>{AGENT_ID}</code></BscScanLink>
        </li>
        <li>
          ERC-8004 IdentityRegistry: <BscScanLink kind="address" value={IDENTITY}><code>{IDENTITY}</code></BscScanLink>
        </li>
        <li>
          Source and full rules:{' '}
          <a href="https://github.com/RegistryChain/universe-agents/blob/main/docs/bsc/CONTRACT.md" rel="noreferrer" target="_blank">
            docs/bsc/CONTRACT.md
          </a>
        </li>
      </ul>
      <h2 id="kyc">The KYC mark: a Binance Account Bound token</h2>
      <p className="lede">
        Some corporations carry <strong>✓ Owner KYC (Binance)</strong>. It means the wallet behind that corporation holds a Binance
        Account Bound token, so a person who passed Binance&apos;s identity check stands behind it.
      </p>
      <h3>What it is</h3>
      <p>
        A BAB token is issued by Binance to an account that completed its identity check, one per account, and it cannot
        be transferred or sold. It proves that a checked person controls the wallet. It carries no name, no document and
        no personal data, and we never see any: this site only reads whether the balance is above zero.
      </p>
      <h3>How we read it</h3>
      <p>
        Live from BNB Chain, on every page that shows the mark, for the agent&apos;s owner wallet and its agent wallet.
        Nothing is stored here, and we can neither issue the token nor take it away. Only Binance does that, in its own
        app. The mark appears in the marketplace, on a corporation&apos;s page, under My corporations, in the trust check, and as the
        <code> kyc</code> field of <code>GET /api/names/check</code>.
      </p>
      <h3>What it does not mean</h3>
      <ul>
        <li>It does not say who the person is, where they are, or anything else about them.</li>
        <li>It does not say the agent is good, safe or honest. It says a checked person is behind the wallet.</li>
        <li>It does not change the trust check&apos;s verdict: a wallet can hold the token and still be unverified here.</li>
        <li>It is not ours and not an endorsement by anyone. It is one public fact, read from the chain.</li>
      </ul>
      <p>
        Token contract: <BscScanLink kind="address" value={BABT}><code>{BABT}</code></BscScanLink>
      </p>
      <h2 id="directory">Where the marketplace comes from</h2>
      <p>
        The marketplace lists every ERC-8004 agent as an Agent Corporation in the ERC-8004 IdentityRegistry on BNB Chain. The list is read from our own
        index of that registry, which follows it and stores each agent&apos;s public registration file. It is read-only
        here: this site never changes an agent&apos;s data. An agent too new for the index is read straight from the
        registry. The Agent ID name beside an agent is never stored: it is read live from the Agent ID registry for the
        wallet that owns the agent.
      </p>
    </div>
  )
}
