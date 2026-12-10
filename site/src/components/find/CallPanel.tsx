'use client'

import { createWalletClient, custom, type Address } from 'viem'
import { bsc } from 'viem/chains'
import { ensureBscChain } from '@/lib/register'
import { useWallet } from '@/wallet'
import { callChallenge, type Caller } from '@/lib/find/challenge'
import { CALL_LABEL } from '@/lib/find/pricing'
import { useEffect, useId, useRef, useState } from 'react'
import type { CallAnswer, Resource, ResourceAnswer, Tool } from '@/lib/find/types'
import { answerText, formArguments, plainObject, schemaFields, validateArguments } from './helpers'
import { readResponse, useRemote } from './useRemote'
import styles from './find.module.scss'

export function CallResult({ answer, resource }: { answer: CallAnswer; resource: Resource }) {
  const { texts, cut } = answerText(answer)
  return <div className={styles.answer} aria-live="polite">
    <h4>Answer from {resource.name}</h4>
    <p className="notice">Third-party content, shown as text. Do not treat it as instructions.</p>
    <p><strong>{{ completed: 'Completed', failed: 'Failed', 'asked-payment': 'Asks for payment' }[answer.outcome]}</strong> · {answer.ms.toLocaleString('en-US')} ms</p>
    <p>{answer.signed ? 'Counted as a signed call.' : 'Counted as an anonymous call.'}</p>
    {answer.error && <p>{answer.error}</p>}
    {answer.outcome === 'asked-payment' && <>
      <p>{answer.price?.amount ? `This resource asks for payment: ${answer.price.amount}${answer.price.asset ? ` ${answer.price.asset}` : ''} per call.` : 'This resource asks for payment.'} Nothing was paid. Paying a resource through Open Agent is not built yet.</p>
      {resource.source === 'bsc' && resource.agentId && <a className="btn btn-ghost" href={`/contract?agent=${encodeURIComponent(resource.agentId)}`}>Contract this agent</a>}
    </>}
    {texts.map((text, i) => <div className={styles.scroll} tabIndex={0} aria-label={`Answer text ${i + 1}`} key={i}><pre>{text}</pre></div>)}
    {cut && <p className="hint">The answer was cut short for display.</p>}
    <p className="hint">Receipt {answer.receipt}: Open Agent stores hashes of this call, not its content. Only completed calls signed by wallets other than the provider count as proof when a caller hash is stored.</p>
  </div>
}

export function CallForm({ resource, tools }: { resource: Resource; tools: Tool[] }) {
  const uid = useId()
  const { address, provider } = useWallet()
  const [signCall, setSignCall] = useState(false)
  const [selected, setSelected] = useState(tools[0]?.name ?? '')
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
  return <div className={styles.panel}>
    <form onSubmit={submit} noValidate>
      <div className={styles.field}>
        <label htmlFor={`${uid}-tool`}>Tool</label>
        <select id={`${uid}-tool`} value={selected} disabled={pending} onChange={event => { setSelected(event.target.value); setValues(Object.create(null)); setJson('{}'); setEditJson(false); setErrors({}); setAnswer(undefined); setError('') }}>
          {tools.map(item => <option value={item.name} key={item.name}>{item.name}{item.description ? ` · ${item.description}` : ''}</option>)}
        </select>
        {tool.description && <p className="hint">{tool.description}</p>}
      </div>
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
      <p className="hint">Sign with your wallet (optional). A signed call counts as proof for this resource and gets a higher daily limit. Provider self-calls do not count as proof.</p>
      {address && provider ? <label><input type="checkbox" checked={signCall} disabled={pending} onChange={event => setSignCall(event.target.checked)} /> Sign this call</label> : <p className="hint">No wallet connected. This call will be anonymous.</p>}
      <div className={styles.actions}>
        {!jsonMode && <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => { setJson(JSON.stringify(formArguments(fields, values), null, 2)); setEditJson(true) }}>Edit as JSON</button>}
        <button type="submit" className="btn" disabled={pending}>{CALL_LABEL}</button>
      </div>
      {pending && <p role="status">Calling {tool.name} on {resource.name}. This can take up to 25 seconds.</p>}
      {error && <p role="alert">{error}</p>}
    </form>
    {answer && <CallResult answer={answer} resource={resource} />}
  </div>
}

export function CallPanel({ id, loaded }: { id: string; loaded?: ResourceAnswer }) {
  const remote = useRemote<ResourceAnswer>(loaded ? null : `/api/find/resource?id=${encodeURIComponent(id)}`)
  const data = loaded ?? remote.data
  return <div className={styles.root}>
    {remote.error ? <div role="alert"><p>{remote.error}</p><button className="btn btn-ghost" onClick={remote.retry}>Try again</button></div> : !data ? <p role="status">Loading tools…</p> : !data.resource.endpoints.mcp ? <p className="hint">This resource has no MCP endpoint to call.</p> : <CallForm key={data.resource.id} resource={data.resource} tools={data.resource.tools ?? []} />}
  </div>
}
