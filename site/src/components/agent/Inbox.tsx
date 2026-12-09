'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { createWalletClient, custom, type Address } from 'viem'
import { bsc } from 'viem/chains'
import { CopyText } from '@/components/CopyText'
import { agentIdOk, cleanText, messageKeyOk, parseStored, readChallenge, replyChallenge, type MailMessage } from '@/lib/inbox'
import { ensureBscChain } from '@/lib/register'
import { useWallet } from '@/wallet'
import styles from './Inbox.module.css'

function errorText(body: unknown, fallback: string): string {
  return body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' ? cleanText(body.error, 300) : fallback
}
function parseMail(value: unknown): MailMessage {
  if (!value || typeof value !== 'object' || !('key' in value) || !messageKeyOk(value.key)) throw new Error('Unreadable email')
  const stored = parseStored({ ...value, v: 2 })
  if (!stored) throw new Error('Unreadable email')
  const { v, msgId, ...message } = stored
  void v; void msgId
  return { ...message, key: value.key }
}

export function Inbox({ agentId, email, alias }: { agentId: string; email?: string; alias?: string }) {
  const heading = useId()
  const { address } = useWallet()
  if (!email) return <section className="record-section"><p className="record-empty">Email is not set up here.</p></section>
  return <section className={`record-section ${styles.inbox}`} aria-labelledby={heading}>
    <div className={`record-section-heading ${styles.heading}`}><h2 id={heading}>Mailbox</h2><span>email for this agent</span></div>
    <div className={styles.content}>
      <div className={styles.addresses}><CopyText text={email} />{alias && alias !== email && <CopyText text={alias} />}</div>
      <p className={styles.note}>Email sent to this address lands here. Only the wallet that owns the agent can read it. Plain text and links are kept; formatting and attachments are dropped.</p>
      <p className={styles.note}>An Agentic Wallet cannot connect to a website. Reading needs an ordinary wallet that owns the agent, or the <a href="/llms.txt">HTTP API</a>.</p>
      {agentIdOk(agentId) ? <OwnerMailbox key={`${agentId}:${address?.toLowerCase() ?? 'disconnected'}`} agentId={BigInt(agentId).toString()} /> : <p className="notice">Use a valid agent number.</p>}
    </div>
  </section>
}

function OwnerMailbox({ agentId }: { agentId: string }) {
  const { address, provider, connect, error } = useWallet()
  const [folders, setFolders] = useState<{ inbox: MailMessage[]; sent: MailMessage[] } | null>(null)
  const [folder, setFolder] = useState<'inbox' | 'sent'>('inbox')
  const [selected, setSelected] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const active = useRef(false), reading = useRef(false)
  const controller = useRef<AbortController | null>(null)
  const endpoint = `/api/inbox/${agentId}`
  useEffect(() => {
    active.current = true
    return () => { active.current = false; controller.current?.abort() }
  }, [])

  async function read() {
    if (!address || !provider || reading.current) return
    reading.current = true; setBusy(true); setNotice(''); setFolders(null); setSelected(null)
    const abort = new AbortController()
    controller.current = abort
    let signed = false
    try {
      const wallet = createWalletClient({ account: address as Address, chain: bsc, transport: custom(provider) })
      await ensureBscChain(wallet)
      if (!active.current) return
      const ts = Math.floor(Date.now() / 1000)
      const sig = await wallet.signMessage({ message: readChallenge(agentId, address, ts) })
      signed = true
      const result = { inbox: [] as MailMessage[], sent: [] as MailMessage[] }
      for (const name of ['inbox', 'sent'] as const) {
        if (!active.current) return
        const query = new URLSearchParams({ address, ts: String(ts), sig, folder: name })
        const response = await fetch(`${endpoint}?${query}`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: abort.signal })
        const body: unknown = await response.json()
        if (!response.ok) { if (active.current) setNotice(errorText(body, 'The mailbox could not be read. Try again later.')); return }
        if (!body || typeof body !== 'object' || !('messages' in body) || !Array.isArray(body.messages) || body.messages.length > 50) throw new Error('Unreadable mailbox')
        result[name] = body.messages.map(parseMail)
      }
      if (active.current) setFolders(result)
    } catch {
      if (active.current) setNotice(signed ? 'The mailbox could not be read. Try again later.' : 'The wallet did not sign the request. Try again when you are ready.')
    } finally { reading.current = false; if (active.current) setBusy(false) }
  }
  const messages = folders?.[folder] ?? []
  const message = messages.find((item) => item.key === selected)
  return <div className={styles.panel}>
    {address ? <button className="btn" type="button" disabled={busy || !provider} onClick={() => void read()}>{busy ? 'Sign in your wallet, then wait…' : 'Sign to open the mailbox'}</button> : <button className="btn" type="button" onClick={() => void connect()}>Connect wallet to read</button>}
    {notice && <p className={styles.error} role="alert">{notice}</p>}
    {error && <p className={styles.error} role="alert">The wallet could not connect. Try again.</p>}
    {folders && <>
      <div className={styles.tabs} role="group" aria-label="Mailbox folders">{(['inbox', 'sent'] as const).map((name) => <button className="btn btn-ghost" key={name} type="button" aria-pressed={folder === name} onClick={() => { setFolder(name); setSelected(null) }}>{name === 'inbox' ? 'Inbox' : 'Sent'} ({folders[name].length})</button>)}</div>
      {!messages.length && <p className="notice" role="status">{folder === 'inbox' ? 'No email yet.' : 'No replies sent yet.'}</p>}
      {message ? <article className={styles.reader}>
        <button className="btn btn-ghost" type="button" onClick={() => setSelected(null)}>Back to {folder === 'inbox' ? 'Inbox' : 'Sent'}</button>
        <h3>{message.subject || '(no subject)'}</h3>
        <p className={styles.from}>{message.from.name && <strong>{message.from.name} · </strong>}{message.from.address || 'Unknown sender'}</p>
        <p className={styles.note}>To: {message.to}</p>
        <time dateTime={message.at}>{new Date(message.at).toLocaleString()}</time>
        {message.otp && <div className={styles.otp}><span className="pill">OTP</span><CopyText text={message.otp.code} /></div>}
        {message.dir === 'in' && message.dmarc !== 'pass' && <p className={styles.note}>sender not verified</p>}
        <p className={styles.message}>{message.text || '(No text.)'}</p>
        {!!message.links.length && <div className={styles.links}><h4>Links</h4>{message.links.map((link) => <CopyText key={link} text={link} />)}</div>}
        {message.dir === 'in' && (message.dmarc === 'pass' ? <Reply key={message.key} agentId={agentId} message={message} onSent={(sent) => {
          if (sent) setFolders((current) => current ? { ...current, sent: [sent, ...current.sent.filter((item) => item.key !== sent.key)].slice(0, 50) } : current)
        }} /> : <p className="notice">You cannot reply: this sender&apos;s address is not verified.</p>)}
      </article> : <ul className={styles.messages}>{messages.map((item) => <li key={item.key}>
        <button className={styles.open} type="button" onClick={() => setSelected(item.key)}>
          <span className={styles.from}>{item.from.name && <strong>{item.from.name} · </strong>}{item.from.address || 'Unknown sender'}</span>
          {item.dir === 'out' && <span className={styles.note}>To: {item.to}</span>}
          <strong>{item.subject || '(no subject)'}</strong><time dateTime={item.at}>{new Date(item.at).toLocaleString()}</time>
        </button>
        {item.otp && <div className={styles.otp}><span className="pill">{item.otp.code}</span><CopyText text={item.otp.code} /></div>}
        {item.dir === 'in' && item.dmarc !== 'pass' && <p className={styles.note}>sender not verified</p>}
      </li>)}</ul>}
    </>}
  </div>
}

function Reply({ agentId, message, onSent }: { agentId: string; message: MailMessage; onSent(message?: MailMessage): void }) {
  const { address, provider } = useWallet()
  const label = useId()
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [failed, setFailed] = useState(false)
  const active = useRef(false), sending = useRef(false)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  async function send(event: FormEvent) {
    event.preventDefault()
    if (!address || !provider || sending.current) return
    const clean = cleanText(text, 5_000, true)
    if (!clean) { setNotice('Write a reply first.'); setFailed(true); return }
    sending.current = true; setBusy(true); setNotice(''); setFailed(false)
    try {
      const wallet = createWalletClient({ account: address as Address, chain: bsc, transport: custom(provider) })
      await ensureBscChain(wallet)
      if (!active.current) return
      const ts = Math.floor(Date.now() / 1000)
      const sig = await wallet.signMessage({ message: replyChallenge(agentId, address, ts, message.key, clean) })
      if (!active.current) return
      const body = JSON.stringify({ address, ts, sig, key: message.key, text: clean })
      if (new TextEncoder().encode(body).byteLength > 16_384) { setNotice('Keep the whole reply request under 16 KB. Try a shorter reply.'); setFailed(true); return }
      const response = await fetch(`/api/inbox/${agentId}/reply`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
      const result: unknown = await response.json()
      if (!active.current) return
      if (!response.ok) { setNotice(errorText(result, 'The reply could not be sent. Try again later.')); setFailed(true); return }
      const sent = result && typeof result === 'object' && 'message' in result ? parseMail(result.message) : undefined
      setText(''); setNotice('Reply sent.'); onSent(sent)
    } catch {
      if (active.current) { setNotice('The reply could not be completed. Check Sent before trying again.'); setFailed(true) }
    } finally { sending.current = false; if (active.current) setBusy(false) }
  }
  return <form className={styles.reply} onSubmit={(event) => void send(event)}>
    <label className={styles.field} htmlFor={label}>Reply to {message.from.address}<textarea id={label} rows={5} maxLength={5_000} required value={text} disabled={busy} onChange={(event) => setText(event.target.value)} /></label>
    <p className={styles.note}>5 replies a day per agent. Replies go only to the verified sender of this email.</p>
    <button className="btn" type="submit" disabled={busy || !provider || !text.trim()}>{busy ? 'Sign in your wallet, then wait…' : 'Sign and send reply'}</button>
    {notice && <p className={failed ? styles.error : 'notice'} role={failed ? 'alert' : 'status'}>{notice}</p>}
  </form>
}
