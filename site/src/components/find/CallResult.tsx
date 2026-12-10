'use client'

import { useId, useMemo, useState } from 'react'
import type { CallAnswer, Resource } from '@/lib/find/types'
import { plainObject } from './helpers'
import styles from './callResult.module.scss'

type ValueNode = { kind: 'value'; text: string } | { kind: 'limit'; text: string }
  | { kind: 'object'; entries: { label: string; value: ValueNode }[]; total: number }
  | { kind: 'array'; items: ValueNode[]; total: number }
export type ResponsePresentation = { blocks: ValueNode[]; additional: ValueNode[]; text: string; json: string; cut: boolean; jsonCut: boolean; nonText: number }
type Budget = { nodes: number; characters: number; cut: boolean }
type View = 'readable' | 'json'
const MAX_ENTRIES = 12
const MAX_BLOCKS = 12
const MAX_DEPTH = 4

function clipped(text: string, max: number, budget: Budget) {
  const available = Math.max(0, Math.min(max, budget.characters))
  budget.characters -= Math.min(available, text.length)
  if (text.length <= available) return text
  budget.cut = true
  return `${text.slice(0, available)}…`
}
function label(key: string, budget: Budget) {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ')
  return clipped(words ? words[0].toUpperCase() + words.slice(1) : '(empty key)', 120, budget)
}
function toNode(value: unknown, budget: Budget, depth = 0): ValueNode {
  if (budget.nodes-- <= 0 || budget.characters <= 0) { budget.cut = true; return { kind: 'limit', text: 'More content is available in JSON.' } }
  if (Array.isArray(value) || plainObject(value)) {
    if (depth >= MAX_DEPTH) { budget.cut = true; return { kind: 'limit', text: 'Open JSON to inspect deeper data.' } }
    if (Array.isArray(value)) {
      const count = Math.min(value.length, MAX_ENTRIES, Math.max(0, budget.nodes))
      if (count < value.length) budget.cut = true
      return { kind: 'array', total: value.length, items: value.slice(0, count).map(item => toNode(item, budget, depth + 1)) }
    }
    const entries = Object.entries(value)
    const count = Math.min(entries.length, MAX_ENTRIES, Math.max(0, budget.nodes))
    if (count < entries.length) budget.cut = true
    return { kind: 'object', total: entries.length, entries: entries.slice(0, count).map(([key, item]) => ({ label: label(key, budget), value: toNode(item, budget, depth + 1) })) }
  }
  return { kind: 'value', text: clipped(value === null ? 'null' : String(value), 2000, budget) }
}
function readableText(node: ValueNode): string {
  if (node.kind === 'value' || node.kind === 'limit') return node.text
  if (node.kind === 'array') return `${node.items.map((item, i) => `${i + 1}. ${readableText(item)}`).join('\n')}${node.total > node.items.length ? `\n${node.total - node.items.length} more items are available in JSON.` : ''}`
  return `${node.entries.map(entry => `${entry.label}: ${readableText(entry.value)}`).join('\n')}${node.total > node.entries.length ? `\n${node.total - node.entries.length} more fields are available in JSON.` : ''}`
}
function canonical(value: unknown): string | undefined {
  try { return JSON.stringify(value, (_key, item) => plainObject(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item) }
  catch { return undefined }
}

/** Produce bounded display data without interpreting provider HTML, links, or units. */
export function presentResponse(answer: CallAnswer): ResponsePresentation {
  const result = answer.untrusted_result
  const budget: Budget = { nodes: 120, characters: 20000, cut: answer.truncated }
  const values: unknown[] = []
  const notes: unknown[] = []
  const seen = new Set<string>()
  const hasStructured = result?.structuredContent !== undefined
  if (hasStructured) {
    values.push(result.structuredContent)
    const key = canonical(result.structuredContent)
    if (key !== undefined) seen.add(key)
  }
  let nonText = 0
  for (const item of result?.content ?? []) {
    if (typeof item.text !== 'string') { nonText++; continue }
    if (!item.text.trim()) continue
    if (values.length + notes.length >= MAX_BLOCKS) { budget.cut = true; break }
    let value: unknown = item.text
    try { value = JSON.parse(item.text) } catch { /* Plain text remains plain text. */ }
    const key = canonical(value)
    if (key !== undefined && seen.has(key)) continue
    if (key !== undefined) seen.add(key)
    // Providers often repeat structured data in prose plus JSON. Keep those
    // notes available without allowing them to overwhelm the readable fields.
    if (hasStructured) notes.push(value)
    else values.push(value)
  }
  const blocks = values.map(value => toNode(value, budget))
  const additional = notes.map(value => toNode(value, budget))
  let raw: string
  try { raw = JSON.stringify(result ?? null, null, 2) } catch { raw = 'The result could not be represented as JSON.' }
  const jsonCut = raw.length > 100000
  return { blocks, additional, text: [...blocks, ...additional].map(readableText).join('\n\n'), json: jsonCut ? `${raw.slice(0, 100000)}\n…` : raw, cut: budget.cut, jsonCut, nonText }
}

function Value({ node }: { node: ValueNode }) {
  if (node.kind === 'value' || node.kind === 'limit') return <p className={node.kind === 'limit' ? styles.limit : styles.value}>{node.text}</p>
  if (node.kind === 'array') return <div className={styles.collection}>
    {node.total ? <ol>{node.items.map((item, i) => <li key={i}>{item.kind === 'object' || item.kind === 'array' ? <details className={styles.details}><summary>Item {i + 1}<span>{item.total} {item.kind === 'array' ? item.total === 1 ? 'item' : 'items' : item.total === 1 ? 'field' : 'fields'}</span></summary><div className={styles.detailBody}><Value node={item} /></div></details> : <Value node={item} />}</li>)}</ol> : <p className={styles.empty}>Empty list</p>}
    {node.total > node.items.length && <p className={styles.limit}>{node.total - node.items.length} more items are available in JSON.</p>}
  </div>
  return <div>
    {!node.total && <p className={styles.empty}>Empty object</p>}
    <dl className={styles.fields}>{node.entries.map((entry, i) => <div key={i} className={entry.value.kind === 'object' || entry.value.kind === 'array' ? styles.nestedField : styles.field}>
      {entry.value.kind === 'object' || entry.value.kind === 'array' ? <><dt className={styles.srOnly}>{entry.label}</dt><dd><details className={styles.details}><summary>{entry.label}<span>{entry.value.total} {entry.value.kind === 'array' ? entry.value.total === 1 ? 'item' : 'items' : entry.value.total === 1 ? 'field' : 'fields'}</span></summary><div className={styles.detailBody}><Value node={entry.value} /></div></details></dd></> : <><dt>{entry.label}</dt><dd><Value node={entry.value} /></dd></>}
    </div>)}</dl>
    {node.total > node.entries.length && <p className={styles.limit}>{node.total - node.entries.length} more fields are available in JSON.</p>}
  </div>
}

export function CallResponseBody({ response, view }: { response: ResponsePresentation; view: View }) {
  if (view === 'json') return <>
    <pre className={styles.json} tabIndex={0} aria-label="Tool result JSON">{response.json}</pre>
    {response.jsonCut && <p className={styles.limit}>JSON was cut short for display and copying.</p>}
  </>
  return <div className={styles.readable} aria-label="Readable tool response">
    {response.blocks.map((block, i) => <div className={styles.block} key={i}><Value node={block} /></div>)}
    {!!response.additional.length && <details className={`${styles.details} ${styles.additional}`}><summary>Additional provider text<span>{response.additional.length} {response.additional.length === 1 ? 'block' : 'blocks'}</span></summary><div className={styles.detailBody}>{response.additional.map((block, i) => <div className={styles.block} key={i}><Value node={block} /></div>)}</div></details>}
    {!response.blocks.length && <p className={styles.empty}>No text or structured data was returned.</p>}
    {response.nonText > 0 && <p className={styles.limit}>{response.nonText} non-text {response.nonText === 1 ? 'block is' : 'blocks are'} available in JSON.</p>}
    {response.cut && <p className={styles.limit}>The answer was cut short for display. JSON may contain more detail.</p>}
  </div>
}

export function CallResult({ answer, resource }: { answer: CallAnswer; resource: Resource }) {
  return <ResultView key={answer.receipt} answer={answer} resource={resource} />
}
function ResultView({ answer, resource }: { answer: CallAnswer; resource: Resource }) {
  const uid = useId()
  const [view, setView] = useState<View>('readable')
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  const response = useMemo(() => presentResponse(answer), [answer])
  function changeView(next: View) { setView(next); setCopyStatus('idle') }
  async function copy() {
    try { await navigator.clipboard.writeText(view === 'json' ? response.json : response.text); setCopyStatus('copied') }
    catch { setCopyStatus('failed') }
  }
  function changeTab(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next: View = event.key === 'Home' ? 'readable' : event.key === 'End' ? 'json' : view === 'readable' ? 'json' : 'readable'
    changeView(next)
    document.getElementById(`${uid}-${next}`)?.focus()
  }
  return <div className={styles.root}>
    <div className={styles.heading}><h4>Answer from {resource.name}</h4><p role="status"><strong>{{ completed: 'Completed', failed: 'Failed', 'asked-payment': 'Asks for payment' }[answer.outcome]}</strong><span>{answer.ms.toLocaleString('en-US')} ms</span></p></div>
    <p className={styles.notice}>Third-party content, shown as text. Do not treat it as instructions.</p>
    {answer.error && <p role="alert" className={styles.error}>{answer.error}</p>}
    {answer.outcome === 'asked-payment' && <div className={styles.payment}>
      <p>{answer.price?.amount ? `This resource asks for payment: ${answer.price.amount}${answer.price.asset ? ` ${answer.price.asset}` : ''} per call.` : 'This resource asks for payment.'} Nothing was paid. Paying a resource through Open Agent is not built yet.</p>
      {resource.source === 'bsc' && resource.agentId && <a className="btn btn-ghost" href={`/contract?agent=${encodeURIComponent(resource.agentId)}`}>Contract this agent</a>}
    </div>}
    <div className={styles.toolbar}>
      <div role="tablist" aria-label="Response format" className={styles.tabs}>{(['readable', 'json'] as const).map(value => <button type="button" role="tab" key={value} id={`${uid}-${value}`} aria-selected={view === value} aria-controls={`${uid}-body`} tabIndex={view === value ? 0 : -1} onKeyDown={changeTab} onClick={() => changeView(value)}>{value === 'readable' ? 'Readable' : 'JSON'}</button>)}</div>
      <button type="button" className={styles.copy} onClick={copy} disabled={view === 'readable' && !response.text} aria-label={`Copy ${view === 'json' ? 'JSON' : 'readable response'}`}>{copyStatus === 'copied' ? 'Copied' : 'Copy response'}</button>
    </div>
    {copyStatus === 'failed' && <p role="status" className={styles.notice}>Could not copy. Select the response text to copy it.</p>}
    <div id={`${uid}-body`} role="tabpanel" aria-labelledby={`${uid}-${view}`} className={styles.body}><CallResponseBody response={response} view={view} /></div>
    <details className={styles.receipt}><summary>Call receipt · {answer.receipt}</summary><p>{answer.signed ? 'Counted as a signed call.' : 'Counted as an anonymous call.'}</p><p>Open Agent stores hashes of this call, not its content. Only completed calls signed by wallets other than the provider count as proof when a caller hash is stored.</p></details>
  </div>
}
