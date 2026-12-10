'use client'

import { CALL_LABEL } from '@/lib/find/pricing'
import { PART_WEIGHTS } from '@/lib/find/rank'
import { useState } from 'react'
import { Avatar } from '@/components/Avatar'
import type { FindAnswer, Liveness, Rejected, Scored } from '@/lib/find/types'
import { CallDialog } from './CallPanel'
import { checkedAgo, gradeLabel, historyLabel, livenessLabel, priceLabel, serializeFindState, type FindState } from './helpers'
import { useRemote } from './useRemote'
import styles from './find.module.scss'

const parts = Object.entries(PART_WEIGHTS).map(([key, weight]) => [key as keyof typeof PART_WEIGHTS, key[0].toUpperCase() + key.slice(1), weight * 100] as const)
export function LiveBadge({ live, detailed = true }: { live: Liveness; detailed?: boolean }) {
  return <div className={styles.badges}><span className={`pill ${live.status === 'live' ? 'pill-verified' : 'pill-warn'}`}>{livenessLabel(live)}</span>{detailed && historyLabel(live) && <span className="hint">{historyLabel(live)}</span>}{live.checkedAt && <span className="hint">{checkedAgo(live.checkedAt)}</span>}</div>
}
export function ResultCard({ item, rank, task = '' }: { item: Scored; rank?: number; task?: string }) {
  const [calling, setCalling] = useState(false)
  const { resource, matches } = item
  const external = resource.source === 'mcp-registry' ? { target: '_blank', rel: 'noreferrer nofollow' } : {}
  const best = matches.reduce<Scored['matches'][number] | undefined>((best, match) => !best || match.credit > best.credit ? match : best, undefined)
  const canCall = resource.liveness.status === 'live' && resource.endpoints.mcp && !!resource.tools?.length
  return <article className={styles.card}>
    <div className={styles.top}>
      <Avatar image={resource.image} name={resource.name} size={44} />
      <div className={styles.identity}><h3><a href={resource.url} {...external}>{resource.name}{resource.source === 'mcp-registry' ? ' ↗' : ''}</a></h3><span className={styles.source}>{resource.source === 'bsc' ? 'BNB Chain agent' : 'MCP Registry'}</span></div>
      {rank !== undefined && <span className={styles.rank} aria-label={`Rank ${rank.toLocaleString('en-US')}`}>#{rank.toLocaleString('en-US')}</span>}
    </div>
    <p className={styles.description}>{resource.description || 'This agent has not published a description.'}</p>
    {task.trim() && best && best.credit > 0 && best.text !== resource.description && <p className={styles.match}><span>{gradeLabel(best.grade)} match</span> {best.text}</p>}
    <LiveBadge live={resource.liveness} detailed={false} />
    <div className={styles.price}><span>Provider price</span><strong>{priceLabel(resource.price)}</strong></div>
    <div className={styles.actions}>
      {canCall && <button className="btn" aria-haspopup="dialog" onClick={() => setCalling(true)}>{CALL_LABEL}</button>}
      {resource.source === 'bsc' && resource.agentId && <a className={`btn ${canCall ? 'btn-ghost' : ''}`} href={`/contract?agent=${encodeURIComponent(resource.agentId)}`}>Contract this agent</a>}
      <a className={styles.profileLink} href={resource.url} {...external}>View profile <span aria-hidden>↗</span></a>
    </div>
    {calling && <CallDialog id={resource.id} name={resource.name} onClose={() => setCalling(false)} />}
    <details className={styles.evidence}><summary>Evidence &amp; ranking details</summary>
      <div className={styles.score} aria-label={`Score ${Math.round(item.score)} out of 100`}><strong>{Math.round(item.score)}<small> / 100</small></strong><span>{task ? 'Task match & evidence score' : 'Evidence score'} · <a href="/ranking">How ranking works</a></span></div>
      <div className={styles.meters}>{parts.map(([key, label, weight]) => <div key={key}><span>{label} {weight}% · {Math.round(item.parts[key] * 100)}%</span><meter min={0} max={1} value={item.parts[key]} aria-label={`${label}, weight ${weight} percent: ${Math.round(item.parts[key] * 100)} percent`}>{item.parts[key]}</meter></div>)}</div>
      <p className="hint">{resource.source === 'bsc' ? 'Source: ERC-8004 registrations on BNB Chain.' : 'Source: Official MCP Registry · not an Agent Corporation. Registry publication is not an endorsement.'}</p>
      {historyLabel(resource.liveness) && <p className="hint">{historyLabel(resource.liveness)}</p>}
      <div className={styles.badges}>
        {resource.accountability.kyc && <span className="pill pill-verified">✓ Owner KYC (Binance)</span>}
        {resource.accountability.name && <span className="pill">{resource.accountability.name.replace(/\.ai$/i, '')}.ai</span>}
        {resource.accountability.charter && <span className="pill">Charter</span>}
        {!!resource.accountability.ratedBy && <span className="pill">Rated by {resource.accountability.ratedBy.toLocaleString('en-US')} {resource.accountability.ratedBy === 1 ? 'wallet' : 'wallets'}</span>}
      </div>
      <h4>Why this rank</h4>
      <ul className={styles.list}>{item.reasons.filter(reason => !best || reason !== `closest skill (${best.grade}): ${best.text}`).map((reason, i) => <li key={i}>✓ {reason}</li>)}</ul>
      {!!item.caveats.length && <><h4>Things to know</h4><ul className={styles.list}>{item.caveats.map((caveat, i) => <li key={i}>{caveat}</li>)}</ul></>}
      {!!matches.length && <div className={styles.scroll} tabIndex={0} aria-label="Skill matches"><table><thead><tr><th scope="col">Skill</th><th scope="col">Grade</th><th scope="col">Similarity</th><th scope="col">Credit</th></tr></thead><tbody>{matches.map((match, i) => <tr key={i}><td>{match.text}</td><td>{gradeLabel(match.grade)}</td><td>{Math.round(match.similarity * 100)}%</td><td>{Math.round(match.credit * 100)}%</td></tr>)}</tbody></table></div>}
      {!!resource.tools?.length && <div className={styles.toolList}><h4>Available tools</h4><div className={styles.badges}>{resource.tools.slice(0, 5).map(tool => <span className="pill" key={tool.name}>{tool.name}</span>)}{resource.tools.length > 5 && <span>+{(resource.tools.length - 5).toLocaleString('en-US')} more</span>}</div></div>}
    </details>
  </article>
}
export function SponsoredResults({ items, task }: { items: Scored[]; task: string }) {
  return items.length ? <section aria-label="Sponsored"><h2>Sponsored</h2><div className={styles.grid}>{items.map((item) => <ResultCard item={item} task={task} key={item.resource.id} />)}</div></section> : null
}
export function RejectedList({ items }: { items: Rejected[] }) {
  return items.length ? <details className={styles.diagnostics}><summary>Not eligible ({items.length.toLocaleString('en-US')})</summary><ul>{items.map(item => <li key={item.resource.id}><strong>{item.resource.name}</strong>: {item.why}</li>)}</ul></details> : null
}
export function RankingLegend() {
  return <aside className={styles.legend}><span>Ranked by capability, availability, accountability and price.</span><a href="/ranking">Understand the ranking <span aria-hidden>→</span></a></aside>
}
export function FindResults({ state }: { state: FindState }) {
  const params = new URLSearchParams(serializeFindState(state))
  params.set('limit', '10')
  if (!state.task.trim()) params.set('browse', 'auto')
  const { data, error, retry } = useRemote<FindAnswer>(`/api/find?${params}`)
  return <section className={styles.root} aria-label={state.task ? 'Task results' : 'Callable resources'}>
    <div className={styles.sectionHeading}><div><h2>{state.task ? `Results for “${state.task}”` : 'Explore agents with endpoints'}</h2><p>{state.task ? 'Matches based on published skills and checked endpoints.' : 'Registered agents with a declared MCP or A2A endpoint. Check status before you call.'}</p></div>{data && <span className={styles.resultCount} role="status">{data.ranked.length.toLocaleString('en-US')} results</span>}</div>
    {error ? <div role="alert" className={styles.empty}><p>{error}</p><button className="btn btn-ghost" onClick={retry}>Try again</button></div> : !data ? <>
      <p role="status" className={styles.loading}>Checking agent capabilities and availability. This can take up to 20 seconds.</p>
      <div className={styles.grid} aria-hidden="true">{[0, 1, 2].map(i => <div className={styles.skeleton} key={i} />)}</div>
    </> : <>
      <SponsoredResults items={data.sponsored ?? []} task={state.task} />
      {!data.ranked.length && <div className={styles.empty}><h3>No matching agents yet</h3><p>No resource matched. Try fewer or different words.</p><a className="btn btn-ghost" href="/marketplace?view=all">Browse all indexed agents</a></div>}
      <div className={styles.grid}>{data.ranked.map((item, index) => <ResultCard item={item} task={state.task} rank={index + 1} key={item.resource.id} />)}</div>
      <details className={styles.diagnostics}><summary>Search coverage &amp; data sources</summary>
        {!!state.task.trim() && <p>{data.sources.map(source => source.error ? `${source.label}: did not answer` : `${source.label}: ${source.found.toLocaleString('en-US')} found`).join(' · ')} · {data.probed.toLocaleString('en-US')} endpoints checked just now</p>}
        {!state.task.trim() && <p>{!data.pool?.at ? 'The first check of all declared addresses has not run yet.' : data.pool.answered === 0 ? 'No agent answered in the last 24 hours.' : `${data.pool.answered.toLocaleString('en-US')} of ${data.pool.valid.toLocaleString('en-US')} agents with a usable address answered in the last 24 hours. ${(data.pool.declared - data.pool.valid).toLocaleString('en-US')} more declare an address that cannot work.`}</p>}
        <p>Agent identities come from ERC-8004 registrations on BNB Chain. Task searches can also include servers published in the <a href="https://registry.modelcontextprotocol.io/" target="_blank" rel="noreferrer">Official MCP Registry ↗</a>. Publication is not verification of quality.</p>
      </details>
      <RejectedList items={data.rejected} />
    </>}
    <RankingLegend />
  </section>
}
export function FindFilters({ state, onChange }: { state: FindState; onChange: (state: FindState) => void }) {
  const moreActive = [state.free, state.kyc, state.corp, !state.registry].filter(Boolean).length
  return <div className={styles.filterRoot}><div className={styles.filters} aria-label="Resource filters">
    <span className={styles.filterLabel}>Filter</span>
    <button type="button" aria-pressed={state.live} onClick={() => onChange({ ...state, live: !state.live })}>Live now</button>
    <select aria-label="Resource protocol" value={state.protocol} onChange={event => onChange({ ...state, protocol: event.target.value as FindState['protocol'] })}>
      <option value="">All protocols</option><option value="mcp">MCP tools</option><option value="a2a">A2A agents</option>
    </select>
    <details className={styles.filterMore}><summary>More filters{moreActive > 0 && ` (${moreActive})`}</summary><div>
      {([['free', 'No payment observed'], ['kyc', 'Owner KYC'], ['corp', 'BNB agents only']] as const).map(([key, label]) => <button type="button" aria-pressed={state[key]} key={key} onClick={() => onChange({ ...state, [key]: !state[key] })}>{label}</button>)}
      <button type="button" aria-pressed={state.registry} onClick={() => onChange({ ...state, registry: !state.registry })}>Include Official MCP Registry</button><p>Registry servers are included in task searches. Browse shows BNB Chain agents.</p><p>Filters are pass or fail. They never change a score.</p></div></details>
  </div></div>
}
