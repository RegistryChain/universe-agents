'use client'

import { CALL_LABEL } from '@/lib/find/pricing'
import { PART_WEIGHTS } from '@/lib/find/rank'
import { useState } from 'react'
import { Avatar } from '@/components/Avatar'
import type { FindAnswer, Liveness, Rejected, Scored } from '@/lib/find/types'
import { CallPanel } from './CallPanel'
import { checkedAgo, gradeLabel, historyLabel, livenessLabel, priceLabel, serializeFindState, type FindState } from './helpers'
import { useRemote } from './useRemote'
import styles from './find.module.scss'

const parts = Object.entries(PART_WEIGHTS).map(([key, weight]) => [key as keyof typeof PART_WEIGHTS, key[0].toUpperCase() + key.slice(1), weight * 100] as const)
export function LiveBadge({ live }: { live: Liveness }) {
  return <div className={styles.badges}><span className={`pill ${live.status === 'live' ? 'pill-verified' : 'pill-warn'}`}>{livenessLabel(live)}</span>{historyLabel(live) && <span className="hint">{historyLabel(live)}</span>}{live.checkedAt && <span className="hint">{checkedAgo(live.checkedAt)}</span>}</div>
}
export function ResultCard({ item, rank, task = '' }: { item: Scored; rank?: number; task?: string }) {
  const [calling, setCalling] = useState(false)
  const { resource, matches } = item
  const external = resource.source === 'mcp-registry' ? { target: '_blank', rel: 'noreferrer nofollow' } : {}
  const best = matches.reduce<Scored['matches'][number] | undefined>((best, match) => !best || match.credit > best.credit ? match : best, undefined)
  return <article className={styles.card}>
    <div className={styles.top}>
      {rank !== undefined && <span aria-label={`Rank ${rank.toLocaleString('en-US')}`}>#{rank.toLocaleString('en-US')}</span>}<Avatar image={resource.image} name={resource.name} size={48} />
      <div className={styles.identity}><h3><a href={resource.url} {...external}>{resource.name}{resource.source === 'mcp-registry' ? ' ↗' : ''}</a></h3><span className="pill">{resource.source === 'bsc' ? 'Agent Corporation' : 'Official MCP Registry · not an Agent Corporation'}</span></div>
      <div className={styles.score} aria-label={`Score ${Math.round(item.score)} out of 100`}>{Math.round(item.score)}<small> / 100</small></div>
    </div>
    <div className={styles.meters}>{parts.map(([key, label, weight]) => <div key={key}><span>{label} {weight}% · {Math.round(item.parts[key] * 100)}%</span><meter min={0} max={1} value={item.parts[key]} aria-label={`${label}, weight ${weight} percent: ${Math.round(item.parts[key] * 100)} percent`}>{item.parts[key]}</meter></div>)}</div>
    <LiveBadge live={resource.liveness} />
    <p>{resource.description}</p>
    <div className={styles.badges}>
      {resource.accountability.kyc && <span className="pill pill-verified">✓ Owner KYC (Binance)</span>}
      {resource.accountability.name && <span className="pill">{resource.accountability.name.replace(/\.ai$/i, '')}.ai</span>}
      {resource.accountability.charter && <span className="pill">Charter</span>}
      {!!resource.accountability.ratedBy && <span className="pill">Rated by {resource.accountability.ratedBy.toLocaleString('en-US')} {resource.accountability.ratedBy === 1 ? 'wallet' : 'wallets'}</span>}
    </div>
    <p>{priceLabel(resource.price)}</p>
    {task.trim() && best && best.text !== resource.description && <p><span className="pill pill-score">{gradeLabel(best.grade)}</span> {best.text}</p>}
    <ul className={styles.list}>{item.reasons.filter(reason => !best || reason !== `closest skill (${best.grade}): ${best.text}`).map((reason, i) => <li key={i}>✓ {reason}</li>)}</ul>
    <ul className={styles.list}>{item.caveats.map((caveat, i) => <li key={i}>! {caveat}</li>)}</ul>
    <details><summary>Why this rank</summary>
      <p>{parts.map(([key, label]) => `${label}: ${item.parts[key]}`).join(' · ')}</p>
      <div className={styles.scroll} tabIndex={0} aria-label="Skill matches"><table><thead><tr><th scope="col">Skill</th><th scope="col">Grade</th><th scope="col">Similarity</th><th scope="col">Credit</th></tr></thead><tbody>{matches.map((match, i) => <tr key={i}><td>{match.text}</td><td>{gradeLabel(match.grade)}</td><td>{match.similarity}</td><td>{match.credit}</td></tr>)}</tbody></table></div>
    </details>
    {!!resource.tools?.length && <div className={styles.badges}>{resource.tools.slice(0, 5).map(tool => <span className="pill" key={tool.name}>{tool.name}</span>)}{resource.tools.length > 5 && <span>+{(resource.tools.length - 5).toLocaleString('en-US')} more</span>}</div>}
    <div className={styles.actions}>
      {resource.liveness.status === 'live' && resource.endpoints.mcp && !!resource.tools?.length && <button className="btn" aria-expanded={calling} onClick={() => setCalling(!calling)}>{CALL_LABEL}</button>}
      {resource.source === 'bsc' && resource.agentId && <a className="btn btn-ghost" href={`/contract?agent=${encodeURIComponent(resource.agentId)}`}>Contract this agent</a>}
      <a className="btn btn-ghost" href={resource.url} {...external}>View page{resource.source === 'mcp-registry' ? ' ↗' : ''}</a>
    </div>
    {calling && <CallPanel id={resource.id} />}
  </article>
}
export function SponsoredResults({ items, task }: { items: Scored[]; task: string }) {
  return items.length ? <section aria-label="Sponsored"><h2>Sponsored</h2>{items.map((item) => <ResultCard item={item} task={task} key={item.resource.id} />)}</section> : null
}
export function RejectedList({ items }: { items: Rejected[] }) {
  return <details><summary>Not eligible ({items.length.toLocaleString('en-US')})</summary><ul>{items.map(item => <li key={item.resource.id}><strong>{item.resource.name}</strong>: {item.why}</li>)}</ul></details>
}
export function RankingLegend() {
  return <aside className={styles.legend}><h3><a href="/ranking">How ranking works</a></h3><dl>
    <dt>Claimed</dt><dd>The registration says so.</dd>
    <dt>Probed</dt><dd>Open Agent called the endpoint and saw the tool.</dd>
    <dt>Attested</dt><dd>Rated by five or more wallets on the ERC-8004 reputation registry.</dd>
    <dt>Proven</dt><dd>A signed caller other than the provider completed a call through Open Agent.</dd>
  </dl><p>Score = {parts.map(([, label, weight]) => `${weight}% ${label.toLowerCase()}`).join(', ')}. Filters are pass or fail and never part of the score.</p></aside>
}
export function FindResults({ state }: { state: FindState }) {
  const params = new URLSearchParams(serializeFindState(state))
  params.set('limit', '10')
  if (!state.task.trim()) params.set('browse', 'auto')
  const { data, error, retry } = useRemote<FindAnswer>(`/api/find?${params}`)
  return <section className={styles.root} aria-label={state.task ? 'Task results' : 'Callable resources'}>
    {!state.task && <><h2>Callable resources</h2><p className="hint">Agent Corporations with an MCP or A2A endpoint.</p></>}
    {error ? <div role="alert"><p>{error}</p><button className="btn btn-ghost" onClick={retry}>Try again</button></div> : !data ? <>
      <p role="status">Searching Agent Corporations on BNB Chain and the Official MCP Registry, then checking the leading endpoints live. This can take up to 20 seconds.</p>
      <div aria-hidden="true">{[0, 1, 2].map(i => <div className={styles.skeleton} key={i} />)}</div>
    </> : <>
      {!!state.task.trim() && <p role="status">{data.sources.map(source => source.error ? `${source.label}: did not answer` : `${source.label}: ${source.found.toLocaleString('en-US')} found`).join(' · ')} · {data.probed.toLocaleString('en-US')} endpoints checked just now</p>}
      {!state.task.trim() && <p>{!data.pool?.at ? 'The first check of all declared addresses has not run yet.' : data.pool.answered === 0 ? 'No Agent Corporation answered in the last 24 hours.' : `${data.pool.answered.toLocaleString('en-US')} of ${data.pool.valid.toLocaleString('en-US')} Agent Corporations with a usable address answered in the last 24 hours. ${(data.pool.declared - data.pool.valid).toLocaleString('en-US')} more declare an address that cannot work.`}</p>}
      <SponsoredResults items={data.sponsored ?? []} task={state.task} />
      {!data.ranked.length && <p>No resource matched. Try fewer or different words.</p>}
      {data.ranked.map((item, index) => <ResultCard item={item} task={state.task} rank={index + 1} key={item.resource.id} />)}
      <RejectedList items={data.rejected} />
    </>}
    <RankingLegend />
  </section>
}
export function FindFilters({ state, onChange }: { state: FindState; onChange: (state: FindState) => void }) {
  return <div className={styles.root}><div className={styles.filters} aria-label="Resource filters">
    <button type="button" aria-pressed={state.live} onClick={() => onChange({ ...state, live: !state.live })}>Live now</button>
    <button type="button" aria-pressed={state.protocol === 'mcp'} onClick={() => onChange({ ...state, protocol: state.protocol === 'mcp' ? '' : 'mcp' })}>Callable over MCP</button>
    {([['free', 'Free'], ['kyc', 'Owner KYC'], ['corp', 'Agent Corporations only'], ['registry', 'Official MCP Registry']] as const).map(([key, label]) => <button type="button" aria-pressed={state[key]} key={key} onClick={() => onChange({ ...state, [key]: !state[key] })}>{label}</button>)}
  </div><p className="hint">Filters are pass or fail. They never change a score.</p></div>
}
