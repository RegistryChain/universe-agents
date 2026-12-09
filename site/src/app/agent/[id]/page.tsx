import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { encodeFunctionData } from 'viem'

import { agentNumber, httpsUrl, preferredHolder } from '@/components/agent/presentation'
import { Avatar } from '@/components/Avatar'
import { BscScanLink } from '@/components/BscScan'
import { CopyText } from '@/components/CopyText'
import { universeNamesAbi } from '@/lib/bsc/abi'
import { kycHolders } from '@/lib/bsc/kyc'
import { CONTRACT, IDENTITY } from '@/lib/bsc/config'
import { getAgentOnChain } from '@/lib/directory/chain'
import { namesOf } from '@/lib/directory/names'
import { getAgentRecord } from '@/lib/directory/results'
import { formedDay, ipfsGatewayUrl, mapDirectoryRow } from '@/lib/directory/rows'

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
    ? { description: agent.description.slice(0, 200) || undefined, title: `${agent.row.name} · agent #${agent.row.agentId} on BNB Chain` }
    : { title: 'Agent not found', description: 'This ERC-8004 agent could not be found on BNB Chain. Return to the directory to search for another agent.' }
}

export default async function AgentPage({ params }: Params) {
  const agent = await load((await params).id)
  if (!agent) notFound()
  const { row } = agent
  const [names, kyc] = await Promise.all([
    namesOf([row.owner, row.agentWallet]),
    kycHolders([row.owner, row.agentWallet]).catch(() => new Set<string>()),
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
            <p className="eyebrow">ERC-8004 agent · BNB Chain</p>
            <h1>{row.name}</h1>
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
                  ✓ Owner KYC · BAB token
                </Link>
              )}
              {handle && (
                <>
                  <Link className="record-badge record-name" href={`/name/${encodeURIComponent(handle)}`}>
                    {handle}.ai
                  </Link>
                  <span className="record-badge record-active">✓ Page claimed</span>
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
        <h2>Is this your agent?</h2>
        <p>
          The owner or the agent wallet can link this agent to its own Agent ID. The first link also claims that wallet&apos;s page, making
          its name and wallet public together. An Agentic Wallet sends a transaction; it never signs in here.
        </p>
        {link && CONTRACT ? (
          <>
            <div className="agent-claim-prompt">
              <span>Tell your agent</span>
              <CopyText text={`Link my ERC-8004 agent ${row.agentId} to my Agent ID on Universe Agents`} />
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
