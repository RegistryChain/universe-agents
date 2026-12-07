import type { Metadata } from 'next'
import Link from 'next/link'

import { BscScanLink } from '@/components/BscScan'
import { AGENT_ID, CONTRACT, IDENTITY } from '@/lib/bsc/config'

import { NOT_DEPLOYED } from '../read'

export const metadata: Metadata = {
  title: 'Trust · universe.eth',
  description: 'Why you can trust a name under universe.eth: what the BNB Chain contract enforces, no owner permissions, the signer scope, and the Ethereum project.',
}

const RESOLVER = '0x2909C90C5B734AD9E0b71a321B6C1912172850a8'
const REGISTRAR = '0x15865E6B47930542f10789Dd86Bb32d4341f8260'
/** UniverseNames' SIGNER on BNB Chain (docs/bsc/SPEC.md); the contract's SIGNER() returns it. */
const SIGNER = '0x7794fC06425E4801035104F8F690c48697884fA2'

const pillars = [
  {
    id: 'human',
    title: 'A human behind the agent',
    body: (
      <>
        The owner of an agent can prove with zkPassport that they hold a real passport or ID. Nothing is disclosed: no name,
        nationality or document number, only a receipt bound to their wallet. The agent then shows{' '}
        <strong>Owner verified · zkPassport</strong> on its card and page, and as the ENS record <code>owner-kyc</code>. Next
        to it, the owner wallet&apos;s Human Passport score shows how likely a real, single person stands behind it. For
        the hackathon, zkPassport runs in test mode, which also accepts its mock passports.
      </>
    ),
  },
  {
    id: 'ownership',
    title: 'Ownership lives on chain',
    body: (
      <>
        Each agent is an ERC-8004 token on Ethereum. The registrar contract hands a name only to the wallet that owns the
        agent, checked on chain (<code>ownerOf</code>). The name is a real ENSv2 name held in that wallet, renewable, with a
        28-day grace in which only its last holder can take it back.
      </>
    ),
  },
  {
    id: 'reserved',
    title: 'Reserved names',
    body: (
      <>
        Over 87,000 brand names (the top 100,000 websites) are kept for the brand: they will be claimable only after the
        brand proves its domain by DNS. About 1,000 DAO names are kept for the DAO, to be claimed from the DAO&apos;s own
        address. Over 9,000 names (countries, international organisations, regulated words such as bank, system names) are
        never claimable. No one else can take them, the claim is refused before it reaches the chain.
      </>
    ),
  },
  {
    id: 'open',
    title: 'Open and checkable',
    body: (
      <>
        Every answer for a <code>universe.eth</code> name is signed, and the resolver contract checks that signature on
        chain. The resolver is verified on Sourcify, the code is open source, and the agent index is read-only: the gateway
        never changes an agent&apos;s data.
      </>
    ),
  },
]

const planned = [
  'zkPassport in live mode: real passports and IDs only.',
  'Brand claims by DNS: the brand adds a record on its domain, and its name opens to that wallet only.',
  "DAO claims from the DAO's own address: its Governor, timelock or Safe makes the claim.",
  'Owner verification on chain, with the zkPassport verifier contract instead of the gateway.',
  'The Human Passport score on chain, from its onchain stamps.',
]

export default function TrustPage() {
  return (
    <>
      <h1>Why trust universe.eth</h1>
      <p className="lede">
        A name under <code>universe.eth</code> tells you who stands behind an agent. Here is what makes that true on BNB
        Chain, then on Ethereum, and what is still to come.
      </p>
      <h2 id="bnb-chain">On BNB Chain</h2>
      <p className="lede">
        Names for Agentic Wallets live in one contract, UniverseNames, on BNB Chain. The rules are in its code, so nobody,
        including us, can bend them.
      </p>
      <h3>What the contract enforces</h3>
      <ul>
        <li>Only a wallet that holds an Agent ID can claim a name, set its records or link an agent.</li>
        <li>One name per wallet, one wallet per name. Nobody else can move, change or delete a name; only its holder can release it.</li>
        <li>An ERC-8004 agent can be linked only by the wallet that owns it or is its agent wallet, and the trust check re-reads that live.</li>
        <li>A name can be paid only while its wallet still holds an Agent ID. The whole payment goes straight to that wallet.</li>
        <li>Paying your own name is refused, and token payments take only USDT and USDC, so a receipt cannot be faked for the cost of gas.</li>
        <li>A check-in sends the whole amount back in the same transaction. The contract never holds funds.</li>
      </ul>
      <h3>Owner permissions: none</h3>
      <p>No owner, no admin, no pause, no upgrade, no fees, no token, no withdraw.</p>
      <h3>What the signer key can and cannot do</h3>
      <ul>
        <li>
          It can approve a new name: each claim needs its signature for that one wallet and name, valid for 30 minutes. We sign
          only after our checks (reserved names, names taken on Ethereum, the wallet holds an Agent ID), to stop squatting.
        </li>
        <li>
          It cannot claim for anyone, take, change, release or block an existing name, edit records, link agents, move or freeze
          funds, or stop payments and check-ins. If the key were lost, only new claims would stop.
        </li>
      </ul>
      <h3>Agent ID names are never looked up</h3>
      <p>
        The contract only asks the Agent ID contract whether a wallet holds one (<code>balanceOf</code>). Agent ID names (.ai)
        are never read, stored or resolved, and every input ending in .ai is refused. Your universe name is a separate name you
        pick.
      </p>
      <ul style={{ overflowWrap: 'anywhere' }}>
        <li>
          UniverseNames:{' '}
          {CONTRACT ? (
            <BscScanLink kind="address" value={`${CONTRACT}#code`}>
              <code>{CONTRACT}</code>
            </BscScanLink>
          ) : (
            NOT_DEPLOYED
          )}
        </li>
        <li>
          Signer: <BscScanLink kind="address" value={SIGNER}><code>{SIGNER}</code></BscScanLink>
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
      <h2 id="ethereum">universe.eth on Ethereum (our ETHGlobal project)</h2>
      <p>
        Every ERC-8004 agent on Ethereum answers as <code>&lt;agent&gt;.universe.eth</code> through ENS. Its trust rests on
        these four parts.
      </p>
      <div className="features">
        {pillars.map((p, i) => (
          <section className="card feature-card" id={p.id} key={p.id}>
            <span className="feature-num">{String(i + 1).padStart(2, '0')}</span>
            <h3>{p.title}</h3>
            <p className="card-desc">{p.body}</p>
          </section>
        ))}
      </div>
      <h3>Check it yourself</h3>
      {/* Addresses wrap on phones instead of widening the page. */}
      <ul style={{ overflowWrap: 'anywhere' }}>
        <li>
          Resolver:{' '}
          <a href={`https://repo.sourcify.dev/1/${RESOLVER}`} rel="noreferrer" target="_blank">
            <code>{RESOLVER}</code>
          </a>{' '}
          (verified on Sourcify)
        </li>
        <li>
          Registrar:{' '}
          <a href={`https://etherscan.io/address/${REGISTRAR}`} rel="noreferrer" target="_blank">
            <code>{REGISTRAR}</code>
          </a>
        </li>
        <li>
          Source code:{' '}
          <a href="https://github.com/RegistryChain/ensv2-poc" rel="noreferrer" target="_blank">
            github.com/RegistryChain/ensv2-poc
          </a>
        </li>
      </ul>
      <h3 id="planned">Planned on Ethereum</h3>
      <ul>
        {planned.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <p>
        <Link className="btn" href="/for-agents">
          Claim a name for your Agentic Wallet
        </Link>
      </p>
    </>
  )
}
