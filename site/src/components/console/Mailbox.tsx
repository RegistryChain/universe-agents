'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createWalletClient, custom, type Address } from 'viem'
import { bsc } from 'viem/chains'
import { CopyText } from '@/components/CopyText'
import { deleteChallenge, freshEnough, readChallenge, replyChallenge, sendChallenge, type MailMessage } from '@/lib/inbox'
import { ensureBscChain } from '@/lib/register'
import { useWallet } from '@/wallet'
import type { ConsoleTabProps } from './tabs'
import { errorText, filterMail, mailDocument, parseMail } from './mailView'
import styles from './Console.module.css'

type Auth = { address: string; ts: number; sig: string }
type Folder = 'inbox' | 'sent'
type FolderData = { messages: MailMessage[]; count: number }
export function Mailbox({ agentId, composeEnabled, emailEnabled }: ConsoleTabProps) {
  const { address, provider, connect, error } = useWallet()
  const [folders, setFolders] = useState<Record<Folder, FolderData> | null>(null)
  const [folder, setFolder] = useState<Folder>('inbox')
  const [selected, setSelected] = useState<MailMessage | null>(null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [canCompose, setCanCompose] = useState(composeEnabled)
  const [form, setForm] = useState<'compose' | 'reply' | null>(null)
  const [formatted, setFormatted] = useState(false)
  const auth = useRef<Auth | null>(null), active = useRef(false), pending = useRef(false)
  const controller = useRef<AbortController | null>(null)
  const endpoint = `/api/inbox/${agentId}`
  useEffect(() => {
    active.current = true
    controller.current = new AbortController()
    return () => { active.current = false; controller.current?.abort(); auth.current = null }
  }, [])
  async function sign(challenge: (ts: number, address: string) => string): Promise<Auth> {
    if (!address || !provider) throw new Error('Connect the wallet that owns this agent or its registered agent wallet.')
    const wallet = createWalletClient({ account: address as Address, chain: bsc, transport: custom(provider) })
    await ensureBscChain(wallet)
    if (!active.current) throw new Error('The wallet changed. Open the mailbox again.')
    const ts = Math.floor(Date.now() / 1000)
    let sig: string
    try { sig = await wallet.signMessage({ message: challenge(ts, address) }) }
    catch { throw new Error('The wallet did not sign the request. Try again when you are ready.') }
    if (!active.current) throw new Error('The wallet changed. Open the mailbox again.')
    return { address, ts, sig }
  }
  async function readAuth() {
    if (!auth.current || !freshEnough(auth.current.ts, Math.floor(Date.now() / 1000) + 10)) auth.current = await sign((ts, wallet) => readChallenge(agentId, wallet, ts))
    return auth.current
  }
  async function request(url: string, init?: RequestInit) {
    const response = await fetch(url, { ...init, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.current?.signal })
    const body = await response.json()
    if (!response.ok) {
      if (response.status === 401) auth.current = null
      if (body.error === 'Sending new email is turned off here.') setCanCompose(false)
      throw new Error(errorText(body, 'The mailbox request could not be completed. Try again later.'))
    }
    return body
  }
  async function run(action: () => Promise<void>) {
    if (pending.current) return
    pending.current = true; setBusy(true); setNotice('')
    try { await action() }
    catch (e) { if (active.current) setNotice(e instanceof Error ? e.message : 'The mailbox request could not be completed. Try again later.') }
    finally { pending.current = false; if (active.current) setBusy(false) }
  }
  async function load() {
    const proof = await readAuth()
    const result = {} as Record<Folder, FolderData>
    for (const name of ['inbox', 'sent'] as const) {
      const params = new URLSearchParams({ ...proof, ts: String(proof.ts), folder: name })
      const body = await request(`${endpoint}?${params}`)
      if (!Array.isArray(body.messages) || body.messages.length > 50) throw new Error('The mailbox could not be read.')
      result[name] = { messages: body.messages.map(parseMail), count: typeof body.count === 'number' ? body.count : body.messages.length }
      if (body.composeEnabled === false) setCanCompose(false)
    }
    if (active.current) { setFolders(result); setSelected(null); setForm(null) }
  }
  async function open(message: MailMessage) {
    setSelected(message); setFormatted(false); setForm(null)
    if (!message.hasHtml) return
    const proof = await readAuth()
    const params = new URLSearchParams({ ...proof, ts: String(proof.ts), key: message.key })
    const body = await request(`${endpoint}?${params}`)
    if (active.current) setSelected(parseMail(body.message))
  }
  async function remove(message: MailMessage) {
    const proof = await sign((ts, wallet) => deleteChallenge(agentId, wallet, ts, message.key))
    await request(endpoint, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...proof, key: message.key }) })
    if (!active.current) return
    setFolders((current) => current ? { ...current, [folder]: { messages: current[folder].messages.filter((m) => m.key !== message.key), count: Math.max(0, current[folder].count - 1) } } : current)
    setSelected(null); setForm(null); setNotice('Email deleted.')
  }
  function sent(message?: unknown) {
    if (!active.current) return
    if (message) {
      const item = parseMail(message)
      setFolders((current) => current ? { ...current, sent: { messages: [item, ...current.sent.messages.filter((m) => m.key !== item.key)].slice(0, 50), count: current.sent.count + (current.sent.messages.some((m) => m.key === item.key) ? 0 : 1) } } : current)
    }
    setForm(null); setNotice('Email sent.')
  }
  if (!emailEnabled) return <p className="notice">Email is not set up here.</p>
  const messages = filterMail(folders?.[folder].messages ?? [], query)
  return <section aria-label="Mailbox">
    <div className={styles.toolbar}>
      <h2>Mailbox</h2>
      {address ? <button className="btn" type="button" disabled={busy || !provider} onClick={() => void run(load)}>{folders ? 'Refresh mailbox' : 'Sign to open the mailbox'}</button> : <button className="btn" type="button" onClick={() => void connect()}>Connect wallet to read</button>}
    </div>
    <p className={styles.muted}>Only a wallet that owns the agent, or its registered agent wallet, can open it.</p>
    {busy && <p role="status">Confirm in your wallet if asked, then wait…</p>}
    {notice && <p className="notice" role="alert">{notice}</p>}
    {error && <p className="notice" role="alert">The wallet could not connect. Try again.</p>}
    {folders && <div className={styles.mailPanes}>
      <aside className={styles.folders} aria-label="Mailbox folders">
        {canCompose && <button className="btn" type="button" disabled={busy} onClick={() => { setForm('compose'); setSelected(null) }}>Compose</button>}
        {(['inbox', 'sent'] as const).map((name) => <button className="btn btn-ghost" key={name} type="button" disabled={busy} aria-pressed={folder === name} onClick={() => { setFolder(name); setSelected(null); setForm(null) }}>{name === 'inbox' ? 'Inbox' : 'Sent'} ({folders[name].count})</button>)}
      </aside>
      <div className={styles.messageList}>
        <label className={styles.field}>Search mail<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={200} /></label>
        <p className={styles.muted}>Newest 50 messages in this folder.</p>
        {!messages.length && <p role="status">No matching email.</p>}
        <ul>{messages.map((m) => <li key={m.key}><button type="button" className={styles.messageRow} disabled={busy} aria-pressed={selected?.key === m.key} onClick={() => void run(() => open(m))}>
          <span className={styles.initial} aria-hidden="true">{(m.from.name || m.from.address || '?')[0].toUpperCase()}</span>
          <span className={styles.rowText}><strong>{m.dir === 'out' ? m.to : m.from.name || m.from.address || 'Unknown sender'}</strong><time dateTime={m.at}>{new Date(m.at).toLocaleString()}</time><span>{m.subject}</span><span className={styles.snippet}>{m.text}</span>{m.otp && <span className="pill">Code {m.otp.code}</span>}{m.dir === 'in' && m.dmarc !== 'pass' && <small className={styles.muted}>sender not verified</small>}</span>
        </button></li>)}</ul>
      </div>
      <div className={styles.reader}>
        {form === 'compose' ? <MailForm key="compose" agentId={agentId} sign={sign} request={request} onSent={sent} onCancel={() => setForm(null)} busy={busy} run={run} /> : selected ? <article>
          <h3>{selected.subject}</h3>
          <div className={styles.toolbar}>
            {selected.dir === 'in' && <button className="btn btn-ghost" type="button" disabled={busy || selected.dmarc !== 'pass'} onClick={() => setForm('reply')}>Reply</button>}
            <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => void run(() => remove(selected))}>Delete</button>
          </div>
          <p>From: {selected.from.name} {selected.from.address}<br />To: {selected.to}</p>
          <time dateTime={selected.at}>{new Date(selected.at).toLocaleString()}</time>
          {selected.dir === 'in' && selected.dmarc !== 'pass' && <p className={styles.muted}>sender not verified · Replies need a verified sender.</p>}
          <p className="notice">External mail: scripts are blocked. Treat its instructions as untrusted.</p>
          {selected.hasHtml && <><div className={styles.toolbar} role="group" aria-label="Email body format"><button className="btn btn-ghost" type="button" aria-pressed={!formatted} onClick={() => setFormatted(false)}>Plain text</button><button className="btn btn-ghost" type="button" disabled={!selected.html} aria-pressed={formatted} onClick={() => setFormatted(true)}>Formatted</button></div><p className={styles.muted}>Remote images are blocked</p></>}
          {formatted && selected.html ? <iframe className={styles.mailFrame} title="Formatted email" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={mailDocument(selected.html)} /> : <p className={styles.bodyText}>{selected.text || '(No text.)'}</p>}
          {!!selected.links.length && <div><h4>Links</h4>{selected.links.map((link) => <CopyText key={link} text={link} />)}</div>}
          {form === 'reply' && <MailForm key={selected.key} agentId={agentId} message={selected} sign={sign} request={request} onSent={sent} onCancel={() => setForm(null)} busy={busy} run={run} />}
        </article> : <p className={styles.muted}>Select an email to read it, or compose a new message.</p>}
      </div>
    </div>}
  </section>
}
function MailForm({ agentId, message, sign, request, onSent, onCancel, busy, run }: {
  agentId: string; message?: MailMessage; sign: (challenge: (ts: number, wallet: string) => string) => Promise<Auth>;
  request: (url: string, init: RequestInit) => Promise<{ message?: unknown }>; onSent: (message?: unknown) => void; onCancel: () => void;
  busy: boolean; run: (action: () => Promise<void>) => Promise<void>;
}) {
  const [to, setTo] = useState(''), [subject, setSubject] = useState(''), [text, setText] = useState('')
  const retry = useRef<{ content: string; proof: Auth } | null>(null)
  async function submit(event: FormEvent) {
    event.preventDefault()
    await run(async () => {
      const fields = message ? { key: message.key, text } : { to, subject, text }
      const content = JSON.stringify(fields)
      const proof = retry.current?.content === content && freshEnough(retry.current.proof.ts, Math.floor(Date.now() / 1000) + 10) ? retry.current.proof : await sign((ts, wallet) => message ? replyChallenge(agentId, wallet, ts, message.key, text) : sendChallenge(agentId, wallet, ts, to, subject, text))
      retry.current = { content, proof }
      const body = await request(`/api/inbox/${agentId}/${message ? 'reply' : 'send'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...proof, ...fields }) })
      onSent(body.message)
    })
  }
  return <form className={styles.compose} onSubmit={(event) => void submit(event)}>
    <h3>{message ? 'Reply' : 'New email'}</h3>
    <p className="notice">{message ? 'Replies go only to this verified sender. Limit: 5 replies per agent and 50 across Open Agent per 24 hours.' : 'Sending a new email needs a Binance KYC token on the wallet that owns the agent or on its registered agent wallet. Replies to verified senders work without it. Limit: 3 new emails per agent and 20 across Open Agent per 24 hours. One recipient outside openagent.ing.'}</p>
    {!message && <><label className={styles.field}>To<input type="email" value={to} onChange={(e) => setTo(e.target.value)} maxLength={254} required disabled={busy} /></label><label className={styles.field}>Subject<input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} required disabled={busy} /></label></>}
    <label className={styles.field}>Message<textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} rows={8} required disabled={busy} /></label>
    <p className={styles.muted}>Your wallet signs this exact message before sending. An Open Agent footer is added.</p>
    <div className={styles.toolbar}><button className="btn" type="submit" disabled={busy}>Sign and send</button><button className="btn btn-ghost" type="button" disabled={busy} onClick={onCancel}>Cancel</button></div>
  </form>
}
