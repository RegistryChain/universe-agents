'use client'

import type { ResourceAnswer } from '@/lib/find/types'
import { CallPanel } from './CallPanel'
import { LiveBadge } from './Results'
import { useRemote } from './useRemote'
import styles from './find.module.scss'

export function AgentToolsContent({ data }: { data: ResourceAnswer }) {
  const { resource, receipts } = data
  const history = data.history.slice(-20)
  if (!resource.protocols.length) return <p className="hint">This agent declares no MCP or A2A endpoint, so there is nothing to check or call.</p>
  return <div className={styles.root}>
    <LiveBadge live={resource.liveness} />
    {!!history.length && <>
      <div className={styles.history} aria-hidden="true">{history.map((check, i) => <span key={i} title={`${check.at}: ${check.ok ? 'answered' : 'did not answer'}`}>{check.ok ? '✓' : '×'}</span>)}</div>
      <p className="hint">answered {history.filter(check => check.ok).length} of the last {history.length} {history.length === 1 ? 'check' : 'checks'}</p>
    </>}
    {!!resource.tools?.length && <details className={styles.evidence}><summary>Tool evidence · {resource.tools.length.toLocaleString('en-US')} tools</summary><div className={styles.proofList}>{resource.tools.map(tool => <div key={tool.name}><strong>{tool.name}</strong><span>{(receipts.provenByTool?.[tool.name] ?? 0) > 0 ? `Proven · ${(receipts.provenByTool![tool.name]).toLocaleString('en-US')} distinct ${receipts.provenByTool![tool.name] === 1 ? 'wallet' : 'wallets'}` : 'Probed'}</span></div>)}</div></details>}
    <CallPanel id={resource.id} loaded={data} />
  </div>
}
export function AgentTools({ agentId }: { agentId: string | number }) {
  const { data, error } = useRemote<ResourceAnswer>(`/api/find/resource?id=${encodeURIComponent(`bsc:${agentId}`)}`)
  return <section className="record-section" aria-labelledby="agent-tools">
    <div className="record-section-heading"><h2 id="agent-tools">Live check and tools</h2></div>
    {error ? <p className="hint" role="status">{error}</p> : data ? <AgentToolsContent data={data} /> : <p role="status">Checking the endpoint…</p>}
  </section>
}
