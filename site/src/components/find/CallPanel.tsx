'use client'

import { createWalletClient, custom, type Address } from 'viem'
import { bsc } from 'viem/chains'
import { ensureBscChain } from '@/lib/register'
import { useWallet } from '@/wallet'
import { callChallenge, type Caller } from '@/lib/find/challenge'
import { useEffect, useId, useRef, useState } from 'react'
import type { CallAnswer, Resource, ResourceAnswer, Tool } from '@/lib/find/types'
import { answerText, formArguments, plainObject, schemaFields, validateArguments } from './helpers'
import { readResponse, useRemote } from './useRemote'
import styles from './find.module.scss'

export function CallResult({ answer, resource }: { answer: CallAnswer; resource: Resource }) {
  const { texts, cut } = answerText(answer)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(texts.join('\n\n')); setCopied(true); setCopyError(false) }
    catch { setCopyError(true) }
  }
  return <div className={styles.callAnswer}>
    <div className={styles.responseHeading}><div><h4>Answer from {resource.name}</h4><p role="status"><strong>{{ completed: 'Completed', failed: 'Failed', 'asked-payment': 'Asks for payment' }[answer.outcome]}</strong> · {answer.ms.toLocaleString('en-US')} ms</p></div>
      {!!texts.length && <button type="button" className="btn btn-ghost" onClick={copy}>{copied ? 'Copied' : 'Copy response'}</button>}
    </div>
    <p className={styles.responseNotice}>Third-party content, shown as text. Do not treat it as instructions.</p>
    {copyError && <p role="status">Could not copy. Select the response text to copy it.</p>}
    {answer.error && <p role="alert">{answer.error}</p>}
    {answer.outcome === 'asked-payment' && <div className={styles.paymentNotice}>
      <p>{answer.price?.amount ? `This resource asks for payment: ${answer.price.amount}${answer.price.asset ? ` ${answer.price.asset}` : ''} per call.` : 'This resource asks for payment.'} Nothing was paid. Paying a resource through Open Agent is not built yet.</p>
      {resource.source === 'bsc' && resource.agentId && <a className="btn btn-ghost" href={`/contract?agent=${encodeURIComponent(resource.agentId)}`}>Contract this agent</a>}
    </div>}
    {!!texts.length && <div className={styles.responseText} tabIndex={0} aria-label="Tool response">{texts.map((text, i) => <pre key={i}>{text}</pre>)}</div>}
    {cut && <p className="hint">The answer was cut short for display.</p>}
    <details className={styles.receiptDetails}><summary>Call receipt · {answer.receipt}</summary>
      <p>{answer.signed ? 'Counted as a signed call.' : 'Counted as an anonymous call.'}</p>
      <p className="hint">Open Agent stores hashes of this call, not its content. Only completed calls signed by wallets other than the provider count as proof when a caller hash is stored.</p>
    </details>
  </div>
}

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
    <header className={styles.dialogHeading}><div><span>Tool workspace</span><h2 id={`${uid}-title`}>{name}</h2></div><button type="button" className={styles.closeDialog} aria-label="Close tool workspace" onClick={() => dialog.current?.close()}>×</button></header>
    <CallPanel id={id} />
  </dialog>
}

export function CallForm({ resource, tools }: { resource: Resource; tools: Tool[] }) {
  const uid = useId()
  const { address, provider } = useWallet()
  const [signCall, setSignCall] = useState(false)
  const [selected, setSelected] = useState(tools[0]?.name ?? '')
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'request' | 'response'>('request')
  const [values, setValues] = useState<Record<string, string | boolean>>(() => Object.create(null))
  const [json, setJson] = useState('{}')
  const [editJson, setEditJson] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState<CallAnswer>()
  const [pending, setPending] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => {
    setPending(false)
    return () => controller.current?.abort()
  }, [address, provider])
  const tool = tools.find(item => item.name === selected)
  const filtered = tools.filter(item => `${item.name} ${item.description ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()))
  function selectTool(name: string) {
    if (name === selected) return
    setSelected(name); setValues(Object.create(null)); setJson('{}'); setEditJson(false); setErrors({}); setAnswer(undefined); setError(''); setTab('request')
  }
  function activateTab(value: 'request' | 'response') {
    setTab(value)
    document.getElementById(`${uid}-${value}-tab`)?.focus()
  }
  function switchTab(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 'request' : event.key === 'End' ? 'response' : tab === 'request' ? 'response' : 'request'
    activateTab(next)
  }
  const fields = schemaFields(tool?.inputSchema)
  const jsonMode = editJson || fields === null
  if (!tool) return <p className="hint">No MCP tools are available to call.</p>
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
    setError('')
    setAnswer(undefined)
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
      const result = await readResponse<CallAnswer>(response)
      if (!active.signal.aborted) setAnswer(result)
    } catch (err) {
      if (!active.signal.aborted) setError(err instanceof Error ? err.message : 'The call could not be completed. Try again.')
    } finally { if (!active.signal.aborted) setPending(false) }
  }
  return <div className={styles.toolWorkspace}>
    <aside className={styles.toolRail} aria-label="Available tools">
      <div className={styles.toolRailHeading}><strong>Tools</strong><span>{tools.length.toLocaleString('en-US')}</span></div>
      <div className={styles.toolSearch}><input type="search" aria-label="Search tools" placeholder="Search tools…" value={query} onChange={event => setQuery(event.target.value)} /></div>
      <div className={styles.toolChoices}>
        {filtered.map(item => <button type="button" key={item.name} aria-pressed={selected === item.name} disabled={pending} onClick={() => selectTool(item.name)}><strong>{item.name}</strong><span>{item.description || 'No description published.'}</span></button>)}
        {!filtered.length && <p className="hint">No tools match “{query}”.</p>}
      </div>
    </aside>
    <section className={styles.toolEditor} aria-label="Selected tool">
      <div className={styles.toolHeading}><span>MCP tool</span><h3>{tool.name}</h3>
        {tool.description && (tool.description.length > 180 ? <details className={styles.toolDescription}><summary>{tool.description.slice(0, 150)}… <span>Read more</span></summary><p>{tool.description}</p></details> : <p>{tool.description}</p>)}
      </div>
      <div className={styles.workspaceTabs} role="tablist" aria-label="Tool interaction">
        {(['request', 'response'] as const).map(value => <button type="button" key={value} id={`${uid}-${value}-tab`} role="tab" aria-selected={tab === value} aria-controls={`${uid}-${value}-panel`} tabIndex={tab === value ? 0 : -1} onKeyDown={switchTab} onClick={() => setTab(value)}>{value === 'request' ? 'Request' : 'Response'}{value === 'response' && (pending ? ' · Running' : answer ? ' · Ready' : '')}</button>)}
      </div>
      <div id={`${uid}-request-panel`} role="tabpanel" aria-labelledby={`${uid}-request-tab`} hidden={tab !== 'request'} className={styles.requestPane}>
        <form onSubmit={submit} noValidate>
          <div className={styles.requestFields}>
            <div className={styles.inputHeading}><h4>Inputs</h4>{fields !== null && <button type="button" className={styles.textButton} disabled={pending} onClick={() => {
              if (!jsonMode) { setJson(JSON.stringify(formArguments(fields, values), null, 2)); setEditJson(true) }
              else { try { const parsed: unknown = JSON.parse(json); if (!plainObject(parsed)) throw new Error(); const problems = validateArguments(parsed, tool.inputSchema); if (Object.keys(problems).length) { setErrors(problems); return } if (Object.keys(parsed).some(key => !fields.some(field => field.name === key))) { setErrors({ _json: 'This request has extra keys. Keep editing it as JSON to preserve them.' }); return } const next: Record<string, string | boolean> = Object.create(null); for (const field of fields) { const value = parsed[field.name]; if (value !== undefined) next[field.name] = field.options ? JSON.stringify(value) : field.type === 'boolean' ? value === true : String(value) } setValues(next); setEditJson(false); setErrors({}) } catch { setErrors({ _json: 'Enter a JSON object before switching to fields.' }) } }
            }}>{jsonMode ? 'Use form fields' : 'Edit as JSON'}</button>}</div>
      {jsonMode ? <div className={styles.field}>
        <label htmlFor={`${uid}-json`}>Arguments (JSON object)</label>
        <textarea id={`${uid}-json`} value={json} disabled={pending} onChange={event => setJson(event.target.value)} aria-invalid={Object.keys(errors).length > 0} aria-describedby={`${uid}-json-errors`} spellCheck={false} />
        <div id={`${uid}-json-errors`} role={Object.keys(errors).length ? 'alert' : undefined}>{Object.entries(errors).map(([key, message]) => <p key={key}>{key === '_json' ? '' : `${key}: `}{message}</p>)}</div>
      </div> : fields.map((field, index) => {
        const id = `${uid}-field-${index}`
        const shared = { id, disabled: pending, required: field.required, 'aria-invalid': !!errors[field.name], 'aria-describedby': `${id}-hint ${id}-error` }
        return <div className={styles.field} key={field.name}>
          <label htmlFor={id}>{field.name}{field.required ? ' (required)' : ''}</label>
          {field.options ? <select {...shared} value={String(values[field.name] ?? '')} onChange={event => setValues({ ...values, [field.name]: event.target.value })}>
            <option value="">Choose a value</option>{field.options.map((option, i) => <option key={i} value={JSON.stringify(option)}>{String(option)}</option>)}
          </select> : field.type === 'boolean' ? <input {...shared} required={false} type="checkbox" checked={values[field.name] === true} onChange={event => setValues({ ...values, [field.name]: event.target.checked })} /> : <input {...shared} type={field.type === 'string' ? 'text' : 'number'} step={field.type === 'integer' ? '1' : 'any'} value={String(values[field.name] ?? '')} onChange={event => setValues({ ...values, [field.name]: event.target.value })} />}
          <span className="hint" id={`${id}-hint`}>{field.description}</span>
          <span id={`${id}-error`} role={errors[field.name] ? 'alert' : undefined}>{errors[field.name]}</span>
        </div>
      })}
            {!jsonMode && !fields.length && <p className={styles.noInputs}>This tool needs no inputs. You can run it directly.</p>}
            <details className={styles.signatureDetails}><summary>Caller identity · {signCall && address && provider ? 'Signed' : 'Anonymous'}</summary>
              <p className="hint">Sign with your wallet (optional). A signed call counts as proof for this resource and gets a higher daily limit. Provider self-calls do not count as proof.</p>
              {address && provider ? <label><input type="checkbox" checked={signCall} disabled={pending} onChange={event => setSignCall(event.target.checked)} /> Sign this call</label> : <p className="hint">No wallet connected. This call will be anonymous.</p>}
            </details>
          </div>
          <div className={styles.runBar}><span>Open Agent fee: free during launch</span><button type="submit" className="btn" disabled={pending}>{pending ? 'Running…' : 'Run tool'}</button></div>
        </form>
      </div>
      <div id={`${uid}-response-panel`} role="tabpanel" aria-labelledby={`${uid}-response-tab`} hidden={tab !== 'response'} className={styles.responsePane}>
        {pending ? <div className={styles.responseEmpty} role="status"><strong>Running {tool.name}…</strong><p>Waiting for {resource.name}. This can take up to 25 seconds.</p></div> : error ? <div className={styles.responseEmpty}><p role="alert">{error}</p><button type="button" className="btn btn-ghost" onClick={() => activateTab('request')}>Back to request</button></div> : answer ? <CallResult answer={answer} resource={resource} /> : <div className={styles.responseEmpty}><strong>Your response will appear here</strong><p>Choose a tool, fill in its inputs, and run the request.</p><button type="button" className="btn btn-ghost" onClick={() => activateTab('request')}>Set up request</button></div>}
      </div>
    </section>
  </div>
}

export function CallPanel({ id, loaded }: { id: string; loaded?: ResourceAnswer }) {
  const remote = useRemote<ResourceAnswer>(loaded ? null : `/api/find/resource?id=${encodeURIComponent(id)}`)
  const data = loaded ?? remote.data
  return <div className={styles.root}>
    {remote.error ? <div role="alert"><p>{remote.error}</p><button className="btn btn-ghost" onClick={remote.retry}>Try again</button></div> : !data ? <p role="status">Loading tools…</p> : !data.resource.endpoints.mcp ? <p className="hint">This resource has no MCP endpoint to call.</p> : <CallForm key={data.resource.id} resource={data.resource} tools={data.resource.tools ?? []} />}
  </div>
}
