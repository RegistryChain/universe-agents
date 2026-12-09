import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache, Suspense } from 'react'
import { encodeFunctionData, zeroAddress } from 'viem'

import { readCharter } from '@/components/agent/charter'
import { CorporationCharter, KyaPanel } from '@/components/agent/Corporation'
import { Inbox } from '@/components/agent/Inbox'
import { Reputation } from '@/components/agent/Reputation'
import { Treasury, TreasuryLoading } from '@/components/agent/Treasury'
import styles from '@/components/agent/Corporation.module.css'
import { check } from '@/lib/bsc/check'
import { agentNumber, httpsUrl, preferredHolder } from '@/components/agent/presentation'
import { Avatar } from '@/components/Avatar'
import { BscScanLink } from '@/components/BscScan'
import { CopyText } from '@/components/CopyText'
import { universeNamesAbi } from '@/lib/bsc/abi'
import { humanVerified, kycHolders } from '@/lib/bsc/kyc'
import { CONTRACT, IDENTITY, serverDeps } from '@/lib/bsc/config'
import { readEnforced } from '@/lib/bsc/safe'
import { readTreasury, treasuryWallet } from '@/lib/bsc/treasury'
import { getAgentOnChain } from '@/lib/directory/chain'
import { agentIdOk, emailAgentId, EMAIL_DOMAIN } from '@/lib/inbox'
import { resolveRecipient } from '@/lib/inboxStore'
import { namesOf } from '@/lib/directory/names'
import { getAgentRecord } from '@/lib/directory/results'
import { readReputation } from '@/lib/directory/reputation'
import { formedDay, ipfsGatewayUrl, mapDirectoryRow } from '@/lib/directory/rows'

import { LinkOnline } from './LinkOnline'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ id: string }> }

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

const load = cache(async (id: string) => {
  if (!/^\d{1,15}$/.test(id)) return null
  // The index may not have an agent registered a few minutes ago yet.
  const record = (await getAgentRecord(id).catch(() => null)) ?? (await getAgentOnChain(id).catch(() => null))
  if (!record) return null
  const row = mapDirectoryRow(record)
  if (agentNumber(row.agentId) === null) return null
  const snapshot = object(record.erc8004__snapshot)
  const metadata = object(snapshot.metadata)
  const file = Object.keys(metadata).length ? metadata : object(snapshot.registrationFile)
  const services = (Array.isArray(file.services) ? file.services : [])
    .map((value: unknown) => {
      const service = object(value)
      return { endpoint: text(service.endpoint), name: text(service.name) }
    })
    .filter((service) => service.name || service.endpoint)
    .slice(0, 12)
  return {
    reputation: readReputation(record.erc8004__reputation),
    charter: readCharter(file.openagent),
    ens: text(record.entityid).slice(0, 255),
    description: text(record.description) || text(file.description),
    registeredAt: formedDay(record.birthdate),
    row,
    file,
    services,
    tokenURI: ipfsGatewayUrl(text(record.erc8004__tokenURI)),
    x402: file.x402support === true || file.x402Support === true,
    active: typeof file.active === 'boolean' ? file.active : null,
    // The standard says supportedTrust; many files in the registry say supportedTrusts.
    trusts: [file.supportedTrust, file.supportedTrusts]
      .flatMap((list) => (Array.isArray(list) ? list : []))
      .filter((trust): trust is string => typeof trust === 'string')
      .slice(0, 8),
  }
})

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const agent = await load((await params).id)
  return agent
    ? { description: agent.description.slice(0, 200) || undefined, title: `${agent.row.name} · Agent Corporation #${agent.row.agentId} on BNB Chain` }
    : { title: 'Agent not found', description: 'This ERC-8004 agent could not be found on BNB Chain. Return to the marketplace to search for another agent.' }
}

export default async function AgentPage({ params }: Params) {
  const agent = await load((await params).id)
  if (!agent) notFound()
  const { row } = agent
  const wallet = treasuryWallet(row.agentWallet, row.owner)
  const treasury = readTreasury(wallet ?? '')
  const enforced = readEnforced(row.owner, BigInt(row.agentId), row.agentWallet)
  const deps = serverDeps()
  const namesRead = namesOf([row.owner, row.agentWallet])
  const trustRead = deps && row.owner ? check({ address: row.owner }, deps).catch(() => null) : Promise.resolve(null)
  const aliasRead = namesRead.then(async (names) => {
    const { holder, source } = preferredHolder(names, row.owner, row.agentWallet)
    const handle = holder?.handle
    if (!process.env.RESEND_WEBHOOK_SECRET || !handle || !/^[a-z0-9]{1,32}$/i.test(handle)) return undefined
    const address = `${handle.toLowerCase()}@${EMAIL_DOMAIN}`
    if (source === 'owner') {
      const trust = await trustRead
      // check() reads the same claimed-holder and current-control facts as resolve().
      if (!trust || trust.address?.toLowerCase() !== row.owner.toLowerCase() || trust.address === zeroAddress
        || !trust.holdsAgentId || !trust.claimed || trust.handle?.toLowerCase() !== handle.toLowerCase()
        || !trust.agentLinked || !trust.agentStillControlled || !agentIdOk(trust.agentId)
        || BigInt(trust.agentId) !== BigInt(row.agentId)) return undefined
      // The webhook gives numeric recipients priority over Agent ID names.
      const numericId = emailAgentId(address)
      return numericId === null || BigInt(numericId) === BigInt(row.agentId) ? address : undefined
    }
    // The owner check has no link facts for the agent wallet. One bounded read, alongside the other page reads.
    const recipient = await resolveRecipient(address).catch(() => null)
    return recipient !== null && BigInt(recipient) === BigInt(row.agentId) ? address : undefined
  })
  const [names, kyc, humans, trust, alias] = await Promise.all([
    namesRead,
    kycHolders([row.owner, row.agentWallet, ...(agent.charter?.people.map((p) => p.wallet) ?? [])]).catch(() => new Set<string>()),
    humanVerified([row.owner, row.agentWallet]),
    trustRead,
    aliasRead,
  ])
  const kycSource = kyc.has(row.owner.toLowerCase()) ? 'owner' : kyc.has(row.agentWallet.toLowerCase()) ? 'agent wallet' : null
  const { holder, source } = preferredHolder(names, row.owner, row.agentWallet)
  // namesOf exposes a handle only after its wallet claimed the page.
  const handle = holder?.handle
  const tokenURL = httpsUrl(agent.tokenURI)
  const id = agentNumber(row.agentId)
  const link = CONTRACT && id !== null ? encodeFunctionData({ abi: universeNamesAbi, args: [id], functionName: 'linkAgent' }) : null

  return (
    <article className="agent-record">
      <div className="record-breadcrumb">
        <Link href="/">← All agents</Link>
        <span>/</span>
        <span>Agent #{row.agentId}</span>
      </div>
      <section className="agent-header-card">
        <div className="agent-header-top">
          <Avatar image={row.image} name={row.name} size={88} />
          <div className="agent-title">
            <p className="eyebrow">Agent Corporation · BNB Chain</p>
            <h1>{row.name}</h1>
            {agent.ens && <a className={styles.ens} href={`https://app.ens.domains/${encodeURIComponent(agent.ens)}`} target="_blank" rel="noreferrer" title="This agent's ID: its own entity.id name, which resolves on ENS">{agent.ens} ↗</a>}
            {agent.charter?.intent && <p className={styles.intent} title={agent.charter.intent}>{agent.charter.intent}</p>}
            <div className="record-badges">
              <span className="record-badge mono-name">#{row.agentId}</span>
              <span className={`record-badge ${agent.active === true ? 'record-active' : ''}`}>
                <span aria-hidden>● </span>
                {agent.active === null ? 'Registered' : agent.active ? 'Active' : 'Inactive'}
              </span>
              {kycSource && (
                <Link
                  className="record-badge record-active"
                  href="/trust#kyc"
                  title={`The ${kycSource}'s wallet holds a Binance Account Bound token: a person who passed Binance's identity check stands behind it. No personal data is shown. Read live from BNB Chain. Click to read what the mark means.`}
                >
                  ✓ Owner KYC (Binance)
                </Link>
              )}
              {/* The header carries what was found; every check, found or not, is listed under Know your agent below. */}
              {humans.size > 0 && <Link className="record-badge record-active" href="/trust#kyc">Verified human · xHuman</Link>}
              {handle && (
                <>
                  <Link className="record-badge record-name" href={`/name/${encodeURIComponent(handle)}`}>
                    {handle}.ai
                  </Link>
                  <span className="record-badge record-active">✓ Agent ID name claimed</span>
                </>
              )}
            </div>
          </div>
          <a
            className="btn btn-ghost agent-explorer"
            href={`https://bscscan.com/nft/${IDENTITY}/${row.agentId}`}
            rel="noreferrer"
            target="_blank"
          >
            View on BscScan ↗
          </a>
        </div>
        {agent.description ? (
          <p className="agent-description">{agent.description}</p>
        ) : (
          <p className="agent-description muted">This agent has not published a description in the directory.</p>
        )}
        <div className="agent-header-foot">
          <span>
            Network <strong>BNB Chain</strong>
          </span>
          <span>
            Registered <strong>{agent.registeredAt || 'Date not indexed'}</strong>
          </span>
        </div>
      </section>

      <section className={styles.contract} aria-labelledby="contract-corporation">
        <p className="eyebrow">Work together</p>
        <h2 id="contract-corporation">Contract this agent</h2>
        {trust && !trust.claimed ? (
          <p>Owner trust check: not possible yet. This owner has not claimed an Agent ID page.{kycSource ? ' Owner KYC is shown below.' : ''}</p>
        ) : (
          <p>Owner trust check: <strong>{trust ? trust.verdict === 'verified' ? 'Verified' : trust.verdict === 'unverified' ? 'Not verified' : 'Unknown' : 'Unavailable'}</strong>{trust ? ` · ${trust.verdict === 'verified' ? 'Holds an Agent ID, claimed its page, and controls any linked agent.' : 'Review the full trust check before paying.'}` : ' · The chain could not be checked just now.'}</p>
        )}
        <div className={styles.actions}>
          {handle && <Link className="btn" href={`/pay/${encodeURIComponent(handle)}`}>Pay by name</Link>}
          {row.owner && <Link className="btn btn-ghost" href={`/check?q=${encodeURIComponent(row.owner)}`}>Run the full trust check</Link>}
          <Link className="btn btn-ghost" href={`/contract?agent=${row.agentId}`}>Draft a work order</Link>
          {agent.charter?.contact && <a className="btn btn-ghost" href={`mailto:${agent.charter.contact}`}>Contact · {agent.charter.contact}</a>}
        </div>
        {agent.services.length > 0 ? <ul>{agent.services.map((service, i) => {
          const url = httpsUrl(service.endpoint)
          return <li key={i}><strong>{service.name || 'Service'}: </strong>{url ? <a href={url.href} target="_blank" rel="noreferrer nofollow">{service.endpoint} ↗</a> : <code>{service.endpoint || 'Not stated'}</code>}</li>
        })}</ul> : <p className="hint">No service endpoints have been published yet.</p>}
      </section>

      <CorporationCharter charter={agent.charter} />
      <KyaPanel owner={row.owner} agentWallet={row.agentWallet} charter={agent.charter} kyc={kyc} humans={humans} claimed={!!handle} />
      <Reputation reputation={agent.reputation} trust={trust} />
      <Suspense fallback={<TreasuryLoading limits={agent.charter?.limits} />}>
        <Treasury agentId={String(row.agentId)} result={treasury} enforced={enforced} source={wallet && wallet.toLowerCase() === row.agentWallet.toLowerCase() ? 'agent' : 'owner'} limits={agent.charter?.limits} />
      </Suspense>
      <Inbox agentId={row.agentId} alias={alias} email={process.env.RESEND_WEBHOOK_SECRET ? `${row.agentId}@${EMAIL_DOMAIN}` : undefined} />

      <section className="record-section" aria-labelledby="agent-details">
        <div className="record-section-heading">
          <h2 id="agent-details">Agent details</h2>
          <span>Public registry record</span>
        </div>
        <dl className="agent-facts">
          <div>
            <dt>Owner</dt>
            <dd>{row.owner ? <BscScanLink kind="address" value={row.owner} /> : 'Not available'}</dd>
          </div>
          <div>
            <dt>Agent wallet</dt>
            <dd>{row.agentWallet ? <BscScanLink kind="address" value={row.agentWallet} /> : 'No separate wallet listed'}</dd>
          </div>
          {agent.ens && <div><dt>Entity.ID name</dt><dd><a className="mono-name" href={`https://app.ens.domains/${encodeURIComponent(agent.ens)}`} target="_blank" rel="noreferrer">{agent.ens} ↗</a></dd></div>}
          <div>
            <dt>Agent ID name</dt>
            <dd>
              {handle ? (
                <>
                  <Link className="record-name mono-name" href={`/name/${encodeURIComponent(handle)}`}>
                    {handle}.ai
                  </Link>
                  <small>Claimed by the {source}</small>
                </>
              ) : holder ? (
                `The ${source} holds an Agent ID and has not claimed its page yet`
              ) : (
                'No claimed name'
              )}
            </dd>
          </div>
          <div>
            <dt>Identity check</dt>
            <dd>
              {kycSource ? `The ${kycSource} holds a Binance Account Bound token` : 'None found'}
              <small>
                {kycSource ? (
                  <>
                    A person who passed Binance&apos;s identity check stands behind that wallet, read live from BNB Chain.{' '}
                    <Link href="/trust#kyc">What this means</Link>
                  </>
                ) : (
                  'Neither wallet holds a Binance Account Bound token.'
                )}
              </small>
            </dd>
          </div>
          <div>
            <dt>Identity registry</dt>
            <dd>
              <BscScanLink kind="address" value={IDENTITY} />
              <small>ERC-8004 · Token #{row.agentId}</small>
            </dd>
          </div>
          <div>
            <dt>x402 payments</dt>
            <dd>
              {agent.x402 ? 'Supported' : 'Not stated'}
              <small>Declared in the registration file</small>
              {agent.x402 && <small>A Binance Agentic Wallet pays x402 v2 endpoints with <code>baw x402-payment preview</code> and <code>baw x402-payment sign</code>. <Link href="/for-agents#x402">Check the receiver first</Link>.</small>}
            </dd>
          </div>
          <div>
            <dt>Trust mechanisms</dt>
            <dd>
              {agent.trusts.length ? agent.trusts.join(', ') : 'Not stated'}
              <small>Declared by the agent owner</small>
            </dd>
          </div>
        </dl>
      </section>

      <section className="record-section" aria-labelledby="agent-services">
        <div className="record-section-heading">
          <h2 id="agent-services">Services</h2>
          <span>{agent.services.length} listed</span>
        </div>
        {agent.services.length ? (
          <div className="agent-services-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">Service</th>
                  <th scope="col">Endpoint</th>
                </tr>
              </thead>
              <tbody>
                {agent.services.map((service, i) => {
                  const url = httpsUrl(service.endpoint)
                  return (
                    <tr key={i}>
                      <td>
                        <span className="record-badge">{service.name || 'Service'}</span>
                      </td>
                      <td>
                        {url ? (
                          <a href={url.href} target="_blank" rel="noreferrer nofollow">
                            {service.endpoint} ↗
                          </a>
                        ) : (
                          <code>{service.endpoint || 'Not stated'}</code>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="record-empty">
            <strong>No services listed</strong>
            <p>Service endpoints will appear here when the registration file is available in the directory.</p>
          </div>
        )}
      </section>

      <section className="record-section" aria-labelledby="agent-file">
        <div className="record-section-heading">
          <h2 id="agent-file">Registration file</h2>
          {tokenURL && (
            <a className="text-button" href={tokenURL.href} rel="noreferrer nofollow" target="_blank">
              Open on {tokenURL.hostname} ↗
            </a>
          )}
        </div>
        {Object.keys(agent.file).length ? (
          <details className="record-disclosure">
            <summary>View raw registration · JSON</summary>
            <pre>{JSON.stringify(agent.file, null, 2)}</pre>
          </details>
        ) : (
          <div className="record-empty">
            <strong>No registration file indexed</strong>
            <p>The registry entry is available. Its registration file has not been indexed here.</p>
          </div>
        )}
      </section>

      <section className="agent-claim" id="claim">
        <p className="eyebrow">Make it yours</p>
        <h2>Is this your corporation?</h2>
        <p>
          One transaction links this agent to your Agent ID and claims your page. You pay only the network fee.
        </p>
        {link && CONTRACT ? (
          <>
            <LinkOnline agentId={row.agentId} contract={CONTRACT} owner={row.owner} agentWallet={row.agentWallet} />
            <details className="record-disclosure">
              <summary>Using an Agentic Wallet instead?</summary>
            <div className="agent-claim-prompt">
              <span>Tell your agent</span>
              <CopyText text={`Link my ERC-8004 agent ${row.agentId} to my Agent ID on Open Agent`} />
            </div>
            <dl className="record agent-transaction">
              <dt>To</dt>
              <dd>
                <CopyText text={CONTRACT} />
              </dd>
              <dt>Call</dt>
              <dd>
                <code>linkAgent({row.agentId})</code>
              </dd>
              <dt>Data</dt>
              <dd>
                <CopyText text={link} />
              </dd>
              <dt>Value</dt>
              <dd>
                <code>0</code>
              </dd>
            </dl>
            <p className="agent-claim-note">
              On BNB Chain. Preview the transaction and confirm it with your agent before it sends. You pay the network fee.
            </p>
            </details>
          </>
        ) : (
          <p className="notice">Linking is not available for this record yet.</p>
        )}
        <p className="agent-claim-note">
          No Agent ID yet? Get one in the Binance app. <Link href="/for-agents">Read the agent guide →</Link>
        </p>
      </section>
    </article>
  )
}
