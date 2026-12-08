import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { encodeFunctionData } from 'viem'

import { Avatar } from '@/components/Avatar'
import { BscScanLink } from '@/components/BscScan'
import { CopyText } from '@/components/CopyText'
import { universeNamesAbi } from '@/lib/bsc/abi'
import { CONTRACT, IDENTITY } from '@/lib/bsc/config'
import { getAgentOnChain } from '@/lib/directory/chain'
import { namesOf } from '@/lib/directory/names'
import { getAgentRecord } from '@/lib/directory/results'
import { formedDay, ipfsGatewayUrl, mapDirectoryRow } from '@/lib/directory/rows'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ id: string }> }

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** One read per request, shared by the page and its metadata. */
const load = cache(async (id: string) => {
  // An agent registered minutes ago is on chain before the index has it.
  const record = (await getAgentRecord(id).catch(() => null)) ?? (await getAgentOnChain(id).catch(() => null))
  if (!record) {
    return null
  }
  const row = mapDirectoryRow(record)
  // The registration file as the importer saved it: name, description, services.
  const file = ((record.erc8004__snapshot as Record<string, unknown> | undefined)?.metadata ?? {}) as Record<string, unknown>
  const services = (Array.isArray(file.services) ? file.services : [])
    .map((s: Record<string, unknown>) => ({ endpoint: text(s?.endpoint), name: text(s?.name) }))
    .filter((s) => s.name || s.endpoint)
    .slice(0, 12)
  return {
    description: text(record.description) || text(file.description),
    registeredAt: formedDay(record.birthdate),
    row,
    services,
    tokenURI: ipfsGatewayUrl(text(record.erc8004__tokenURI)),
    x402: file.x402Support === true,
  }
})

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const agent = await load((await params).id)
  return agent ? { description: agent.description.slice(0, 200) || undefined, title: `${agent.row.name} · agent #${agent.row.agentId} on BNB Chain` } : {}
}

export default async function AgentPage({ params }: Params) {
  const agent = await load((await params).id)
  if (!agent) {
    notFound()
  }
  const { row } = agent
  const names = await namesOf([row.owner, row.agentWallet])
  const holder = names[row.owner.toLowerCase()] ?? names[row.agentWallet.toLowerCase()]
  // Set only when that wallet claimed its page.
  const handle = holder?.handle
  const link = CONTRACT ? encodeFunctionData({ abi: universeNamesAbi, args: [BigInt(row.agentId)], functionName: 'linkAgent' }) : null

  return (
    <>
      <p>
        <Link href="/">← All agents</Link>
      </p>
      <div className="profile-head">
        <Avatar image={row.image} name={row.name} size={88} />
        <h1>{row.name}</h1>
        {handle && (
          <Link className="pill pill-score" href={`/name/${handle}`}>
            {handle}.ai
          </Link>
        )}
        {handle && <span className="pill pill-verified">Page claimed</span>}
      </div>
      <p className="lede">
        Agent <code>#{row.agentId}</code> on BNB Chain{agent.registeredAt && <>, registered {agent.registeredAt}</>}.
      </p>
      {agent.description && <p>{agent.description}</p>}

      <dl className="record">
        <dt>Owner</dt>
        <dd>{row.owner ? <BscScanLink kind="address" value={row.owner} /> : '—'}</dd>
        {row.agentWallet && (
          <>
            <dt>Agent wallet</dt>
            <dd>
              <BscScanLink kind="address" value={row.agentWallet} />
            </dd>
          </>
        )}
        <dt>Agent ID name</dt>
        <dd>
          {handle ? (
            <Link href={`/name/${handle}`}>{handle}.ai</Link>
          ) : holder ? (
            'The owner holds an Agent ID and has not claimed its page yet'
          ) : (
            'None yet'
          )}
        </dd>
        <dt>Registry</dt>
        <dd>
          <a href={`https://bscscan.com/nft/${IDENTITY}/${row.agentId}`} rel="noreferrer" target="_blank">
            ERC-8004 IdentityRegistry, token {row.agentId}
          </a>
        </dd>
        {agent.tokenURI.startsWith('https://') && (
          <>
            <dt>Registration file</dt>
            <dd>
              <a href={agent.tokenURI} rel="noreferrer nofollow" target="_blank">
                {new URL(agent.tokenURI).hostname}
              </a>
            </dd>
          </>
        )}
        <dt>Takes x402 payments</dt>
        <dd>{agent.x402 ? 'Yes' : 'Not stated'}</dd>
      </dl>

      {agent.services.length > 0 && (
        <>
          <h2>Services</h2>
          <dl className="record">
            {agent.services.map((s, i) => (
              <div key={i} style={{ display: 'contents' }}>
                <dt>{s.name || 'Service'}</dt>
                <dd>
                  <code>{s.endpoint || '—'}</code>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}

      <section className="card" id="claim">
        <h2>Is this your agent?</h2>
        <p className="card-desc">
          The wallet that owns this agent links it to its Agent ID. The agent then shows in the directory under that
          wallet&apos;s own <code>name.ai</code>, with the profile and trust check that go with it. An Agentic Wallet does
          this by sending one transaction; it never signs in here.
        </p>
        {link && CONTRACT ? (
          <>
            <p className="card-desc">
              Tell your agent: <CopyText text={`Link my ERC-8004 agent ${row.agentId} to my Agent ID on Universe Agents`} />
            </p>
            <dl className="record">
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
          </>
        ) : (
          <p className="notice">Linking opens when the contract is live on BNB Chain.</p>
        )}
        <p className="card-desc">
          No Agent ID yet? It is claimed once, in the Binance app. <Link href="/for-agents">How an agent does all of this</Link>
        </p>
      </section>
    </>
  )
}
