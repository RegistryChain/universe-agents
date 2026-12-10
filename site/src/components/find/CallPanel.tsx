'use client'

import { createWalletClient, custom, type Address } from 'viem'
import { bsc } from 'viem/chains'
import { ensureBscChain } from '@/lib/register'
import { useWallet } from '@/wallet'
import { callChallenge, type Caller } from '@/lib/find/challenge'
import { useEffect, useId, useRef, useState } from 'react'
import type { CallAnswer, Resource, ResourceAnswer, Tool } from '@/lib/find/types'
import { checkedAgo, formArguments, livenessLabel, plainObject, schemaFields, validateArguments } from './helpers'
import { readResponse, useRemote } from './useRemote'
import styles from './find.module.scss'

import { CallResult } from './CallResult'
export { CallResult } from './CallResult'

export function CallDialog({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const uid = useId()
  useEffect(() => {
    const element = dialog.current
    const overflow = document.body.style.overflow
    element?.showModal()
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = overflow }
  }, [])
  return <dialog ref={dialog} className={`${styles.root} ${styles.callDialog}`} aria-labelledby={`${uid}-title`} onClose={onClose}>
    <header className={styles.dialogHeading}><div><span>Try agent · MCP tools</span><h2 id={`${uid}-title`}>{name}</h2></div><button type="button" className={styles.closeDialog} aria-label="Close tool workspace" onClick={() => dialog.current?.close()}>×</button></header>
    <CallPanel id={id} />
  </dialog>
}

type Draft = { values: Record<string, string | boolean>; json: string; editJson: boolean }
type ToolResult = { answer?: CallAnswer; error?: string }
const EMPTY_DRAFT: Draft = { values: {}, json: '{}', editJson: false }

export function CallForm({ resource, tools }: { resource: Resource; tools: Tool[] }) {
  const uid = useId()
  const { address, provider } = useWallet()
  const [signCall, setSignCall] = useState(false)
  const [selected, setSelected] = useState(tools[0]?.name ?? '')
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'request' | 'response'>('request')
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [results, setResults] = useState<Record<string, ToolResult>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const picker = useRef<HTMLDetailsElement>(null)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => {
    setPending(false)
    return () => controller.current?.abort()
  }, [address, provider])
  const tool = tools.find(item => item.name === selected)
  const draft = Object.hasOwn(drafts, selected) ? drafts[selected] : EMPTY_DRAFT
  const { values, json, editJson } = draft
  const result = Object.hasOwn(results, selected) ? results[selected] : undefined
  const { answer, error } = result ?? {}
  const fields = schemaFields(tool?.inputSchema)
  const jsonMode = editJson || fields === null
  const filtered = tools.filter(item => `${item.name} ${item.description ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()))
  function updateDraft(patch: Partial<Draft>) {
    setDrafts(previous => ({ ...previous, [selected]: { ...(Object.hasOwn(previous, selected) ? previous[selected] : EMPTY_DRAFT), ...patch } }))
  }
  function selectTool(name: string) {
    setSelected(name); setErrors({}); setTab('request'); setQuery('')
    if (picker.current) { picker.current.open = false; picker.current.querySelector('summary')?.focus() }
  }
  function activateTab(value: 'request' | 'response') {
    setTab(value)
    // Desktop keeps both panes visible; mobile moves focus with the active pane.
    const button = document.getElementById(`${uid}-${value}-tab`)
    if (button?.getClientRects().length) button.focus()
    else if (value === 'request') picker.current?.querySelector('summary')?.focus()
    else document.getElementById(`${uid}-response-panel`)?.focus()
  }
  function switchInputMode() {
    if (!fields || !tool) return
    if (!jsonMode) { updateDraft({ json: JSON.stringify(formArguments(fields, values), null, 2), editJson: true }); setErrors({}); return }
    try {
      const parsed: unknown = JSON.parse(json)
      if (!plainObject(parsed)) throw new Error()
      const problems = validateArguments(parsed, tool.inputSchema)
      if (Object.keys(problems).length) { setErrors(problems); return }
      if (Object.keys(parsed).some(key => !fields.some(field => field.name === key))) { setErrors({ _json: 'This request has extra keys. Keep editing it as JSON to preserve them.' }); return }
      const next: Record<string, string | boolean> = Object.create(null)
      for (const field of fields) {
        const value = Object.hasOwn(parsed, field.name) ? parsed[field.name] : undefined
        if (value !== undefined) next[field.name] = field.options ? JSON.stringify(value) : field.type === 'boolean' ? value === true : String(value)
      }
      updateDraft({ values: next, editJson: false }); setErrors({})
    } catch { setErrors({ _json: 'Enter a JSON object before switching to fields.' }) }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending || !tool) return
    let args: unknown
    try { args = jsonMode ? JSON.parse(json) : formArguments(fields ?? [], values) }
    catch { setErrors({ _json: 'Enter valid JSON.' }); return }
    const problems = validateArguments(args, tool.inputSchema)
    setErrors(problems)
    if (Object.keys(problems).length || !plainObject(args)) return
    setPending(true)
    activateTab('response')
    setResults(previous => ({ ...previous, [selected]: {} }))
    const active = new AbortController()
    controller.current = active
    try {
      let caller: Caller | undefined
      if (signCall && address && provider) {
        const ts = Math.floor(Date.now() / 1000)
        const wallet = createWalletClient({ account: address as Address, chain: bsc, transport: custom(provider) })
        await ensureBscChain(wallet)
        if (active.signal.aborted) return
        const sig = await wallet.signMessage({ message: callChallenge(resource.id, tool.name, address, ts, args) })
        caller = { address, ts, sig }
      }
      if (active.signal.aborted) return
      const response = await fetch('/api/find/call', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: resource.id, tool: tool.name, arguments: args, ...(caller ? { caller } : {}) }), signal: active.signal })
      const answer = await readResponse<CallAnswer>(response)
      if (!active.signal.aborted) setResults(previous => ({ ...previous, [selected]: { answer } }))
    } catch (err) {
      if (!active.signal.aborted) setResults(previous => ({ ...previous, [selected]: { error: err instanceof Error ? err.message : 'The call could not be completed. Try again.' } }))
    } finally { if (!active.signal.aborted) setPending(false) }
  }
  if (!tool) return <p className="hint">No MCP tools are available to call.</p>
  return <div className={styles.toolWorkspace}>
    <header className={styles.workspaceStatus}>
      <span><strong>MCP</strong> · {tools.length.toLocaleString('en-US')} tools available</span>
      <span>{resource.liveness.status === 'live' ? 'Endpoint answered' : livenessLabel(resource.liveness)}{resource.liveness.checkedAt ? ` · ${checkedAgo(resource.liveness.checkedAt)}` : ''}</span>
    </header>
    <div className={styles.workspaceTabs} role="group" aria-label="Tool workspace view">
      {(['request', 'response'] as const).map(value => <button type="button" key={value} id={`${uid}-${value}-tab`} aria-pressed={tab === value} aria-controls={`${uid}-${value}-panel`} onClick={() => setTab(value)}>{value === 'request' ? 'Tool & inputs' : 'Result'}{value === 'response' && (pending ? ' · Running' : answer ? ' · Ready' : '')}</button>)}
    </div>
    <div className={styles.workspaceBody}>
      <section id={`${uid}-request-panel`} className={styles.requestPane} data-active={tab === 'request'} aria-label="Tool controls">
        <form onSubmit={submit} noValidate>
          <div className={styles.requestFields}>
            <div className={styles.toolPickerLabel}>Choose a tool <span>{tools.length}</span></div>
            <details ref={picker} className={styles.toolPicker} onKeyDown={event => {
              if (event.key === 'Escape' && picker.current?.open) { event.preventDefault(); event.stopPropagation(); picker.current.open = false; picker.current.querySelector('summary')?.focus() }
            }}>
              <summary aria-label={`Choose tool: ${tool.name}`} aria-disabled={pending} onClick={event => { if (pending) event.preventDefault() }}>{tool.name}</summary>
              <div className={styles.toolPickerMenu}>
                <input type="search" aria-label="Search tools" placeholder="Search tools…" value={query} onChange={event => setQuery(event.target.value)} disabled={pending} />
                <div className={styles.toolChoices}>{filtered.map(item => <button type="button" key={item.name} aria-pressed={selected === item.name} disabled={pending} onClick={() => selectTool(item.name)}><strong>{item.name}</strong><span>{item.description || 'No description published.'}</span></button>)}{!filtered.length && <p className="hint">No tools match “{query}”.</p>}</div>
              </div>
            </details>
            {tool.description && <div className={styles.toolHeading}>{tool.description.length > 160 ? <details className={styles.toolDescription}><summary>{tool.description.slice(0, 130)}… <span>Read more</span></summary><p>{tool.description}</p></details> : <p>{tool.description}</p>}</div>}
            <div className={styles.inputHeading}><h4>Parameters</h4>{fields !== null && <button type="button" className={styles.textButton} disabled={pending} onClick={switchInputMode}>{jsonMode ? 'Use form fields' : 'Edit as JSON'}</button>}</div>
            {jsonMode ? <div className={styles.field}>
              <label htmlFor={`${uid}-json`}>Arguments (JSON object)</label>
              <textarea id={`${uid}-json`} value={json} disabled={pending} onChange={event => updateDraft({ json: event.target.value })} aria-invalid={Object.keys(errors).length > 0} aria-describedby={`${uid}-json-errors`} spellCheck={false} />
              <div id={`${uid}-json-errors`} role={Object.keys(errors).length ? 'alert' : undefined}>{Object.entries(errors).map(([key, message]) => <p key={key}>{key === '_json' ? '' : `${key}: `}{message}</p>)}</div>
            </div> : fields.map((field, index) => {
              const id = `${uid}-field-${index}`
              const fieldValue = Object.hasOwn(values, field.name) ? values[field.name] : ''
              const fieldError = Object.hasOwn(errors, field.name) ? errors[field.name] : ''
              const shared = { id, disabled: pending, required: field.required, 'aria-invalid': !!fieldError, 'aria-describedby': `${id}-hint ${id}-error` }
              return <div className={styles.field} key={field.name}>
                <label htmlFor={id}>{field.name}<span>{field.required ? 'Required' : 'Optional'}</span></label>
                {field.options ? <select {...shared} value={String(fieldValue)} onChange={event => updateDraft({ values: { ...values, [field.name]: event.target.value } })}>
                  <option value="">{field.required ? 'Choose a value' : 'Not set'}</option>{field.options.map((option, i) => <option key={i} value={JSON.stringify(option)}>{String(option)}</option>)}
                </select> : field.type === 'boolean' ? <select {...shared} value={typeof fieldValue === 'boolean' ? String(fieldValue) : ''} onChange={event => updateDraft({ values: { ...values, [field.name]: event.target.value === '' ? '' : event.target.value === 'true' } })}><option value="">{field.required ? 'Choose a value' : 'Not set'}</option><option value="true">True</option><option value="false">False</option></select> : <input {...shared} type={field.type === 'string' ? 'text' : 'number'} step={field.type === 'integer' ? '1' : 'any'} value={String(fieldValue)} onChange={event => updateDraft({ values: { ...values, [field.name]: event.target.value } })} />}
                {field.description && <span className="hint" id={`${id}-hint`}>{field.description}</span>}
                <span id={`${id}-error`} role={fieldError ? 'alert' : undefined}>{fieldError}</span>
              </div>
            })}
            {!jsonMode && !fields.length && <p className={styles.noInputs}>This tool needs no inputs. You can run it directly.</p>}
            {errors._json && !jsonMode && <p role="alert">{errors._json}</p>}
            <details className={styles.signatureDetails}><summary>Caller identity · {signCall && address && provider ? 'Signed' : 'Anonymous'}</summary>
              <p className="hint">Sign with your wallet (optional). A signed call counts as proof for this resource and gets a higher daily limit. Provider self-calls do not count as proof.</p>
              {address && provider ? <label><input type="checkbox" checked={signCall} disabled={pending} onChange={event => setSignCall(event.target.checked)} /> Sign this call</label> : <p className="hint">No wallet connected. This call will be anonymous.</p>}
            </details>
            <details className={styles.connectionDetails}><summary>Endpoint details</summary><p>MCP endpoint</p><code>{resource.endpoints.mcp}</code><p>Tools come from the latest endpoint check. Each run sends a new request.</p></details>
          </div>
          <div className={styles.runBar}><button type="submit" className="btn" disabled={pending}>{pending ? 'Running…' : answer ? 'Run again' : 'Run tool'}</button><span>Open Agent fee: free during launch</span></div>
        </form>
      </section>
      <section id={`${uid}-response-panel`} data-active={tab === 'response'} className={styles.responsePane} aria-label="Tool result" tabIndex={0}>
        <div className={styles.resultTitle}><h3>Result</h3><span>{tool.name}</span></div>
        {pending ? <div className={styles.responseEmpty} role="status"><strong>Running {tool.name}…</strong><p>Waiting for {resource.name}. This can take up to 25 seconds.</p></div> : error ? <div className={styles.responseEmpty}><p role="alert">{error}</p><button type="button" className="btn btn-ghost" onClick={() => activateTab('request')}>Back to request</button></div> : answer ? <CallResult key={`${selected}-${answer.receipt}`} answer={answer} resource={resource} /> : <div className={styles.responseEmpty}><span aria-hidden="true">↳</span><strong>Ready to run</strong><p>Choose a tool and fill in its parameters.<br />Your response will appear here.</p><button type="button" className={`btn btn-ghost ${styles.mobileSetup}`} onClick={() => activateTab('request')}>Set up request</button></div>}
      </section>
    </div>
  </div>
}

export function CallPanel({ id, loaded }: { id: string; loaded?: ResourceAnswer }) {
  const remote = useRemote<ResourceAnswer>(loaded ? null : `/api/find/resource?id=${encodeURIComponent(id)}`)
  const data = loaded ?? remote.data
  return <div className={styles.root}>
    {remote.error ? <div role="alert"><p>{remote.error}</p><button className="btn btn-ghost" onClick={remote.retry}>Try again</button></div> : !data ? <p role="status">Loading tools…</p> : !data.resource.endpoints.mcp ? <p className="hint">This resource has no MCP endpoint to call.</p> : <CallForm key={data.resource.id} resource={data.resource} tools={data.resource.tools ?? []} />}
  </div>
}
