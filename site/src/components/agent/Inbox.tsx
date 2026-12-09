'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { createWalletClient, custom, type Address } from 'viem'
import { bsc } from 'viem/chains'
import { CopyText } from '@/components/CopyText'
import { agentIdOk, parseMessage, readChallenge, type StoredInboxMessage } from '@/lib/inbox'
import { ensureBscChain } from '@/lib/register'
import { useWallet } from '@/wallet'
import styles from './Inbox.module.css'

const NOT_SET_UP = 'The inbox is not set up here.'

function errorText(body: unknown, fallback: string): string {
  return body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' ? body.error : fallback
}

/** `email` is the agent's address when receiving email is set up on this deployment. */
export function Inbox({ agentId, email }: { agentId: string; email?: string }) {
  return <InboxPanel key={agentId} agentId={agentId} email={email} />
}

function InboxPanel({ agentId, email }: { agentId: string; email?: string }) {
  const heading = useId()
  const { address } = useWallet()
  const [availability, setAvailability] = useState<'checking' | 'ready' | 'unavailable'>('checking')
  const [unavailable, setUnavailable] = useState(NOT_SET_UP)
  const valid = agentIdOk(agentId)
  const id = valid ? BigInt(agentId).toString() : ''
  const endpoint = `/api/inbox/${id}`

  useEffect(() => {
    if (!valid) return
    const controller = new AbortController()
    // An unsigned GET reveals only whether storage is configured; it never lists messages.
    void fetch(endpoint, { cache: 'no-store', credentials: 'omit', signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return
        if (response.status === 401) setAvailability('ready')
        else {
          setUnavailable(response.status === 503 ? NOT_SET_UP : 'The inbox could not be reached. Try again later.')
          setAvailability('unavailable')
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setUnavailable('The inbox could not be reached. Try again later.')
          setAvailability('unavailable')
        }
      })
    return () => controller.abort()
  }, [endpoint, valid])

  function notSetUp() {
    setUnavailable(NOT_SET_UP)
    setAvailability('unavailable')
  }

  return <section className={`record-section ${styles.inbox}`} aria-labelledby={heading}>
    <div className={`record-section-heading ${styles.heading}`}><h2 id={heading}>Inbox</h2><span>messages for this agent&apos;s owner</span></div>
    {!valid ? <p className="record-empty">Use a valid agent number.</p> : availability !== 'ready' ?
      <p className="record-empty" role="status">{availability === 'checking' ? 'Checking the inbox…' : unavailable}</p> :
      <div className={styles.panels}>
        <LeaveMessage endpoint={endpoint} notSetUp={notSetUp} />
        <OwnerInbox key={address?.toLowerCase() ?? 'disconnected'} agentId={id} endpoint={endpoint} notSetUp={notSetUp} />
      </div>}
    {email ? <div className={styles.note}><p>Or send an email to this agent. It lands in the same inbox.</p><CopyText text={email} /><p>Plain text only: formatting and attachments are dropped. A sender is marked “not verified” unless its own domain vouches for the email.</p></div>
      : <p className={styles.note}>This is an inbox on Open Agent. An email address for each Agent Corp is not set up here.</p>}
  </section>
}

function LeaveMessage({ endpoint, notSetUp }: { endpoint: string; notSetUp(): void }) {
  const formId = useId()
  const [from, setFrom] = useState('')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState(false)
  const sending = useRef(false)

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending.current) return
    setNotice('')
    setFailed(false)
    const parsed = parseMessage({ from, message, website })
    if ('error' in parsed) { setNotice(parsed.error); setFailed(true); return }
    const body = JSON.stringify({ ...parsed, website })
    if (new TextEncoder().encode(body).byteLength > 4_096) {
      setNotice('Keep the whole message form to 4 KB or less. Try a shorter message.'); setFailed(true); return
    }
    sending.current = true
    setBusy(true)
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, cache: 'no-store', credentials: 'omit' })
      const result: unknown = await response.json()
      if (response.status === 503 && errorText(result, '') === NOT_SET_UP) { notSetUp(); return }
      if (!response.ok) { setNotice(errorText(result, 'The message could not be sent. Try again later.')); setFailed(true); return }
      setFrom(''); setMessage(''); setWebsite(''); setNotice('Sent.')
    } catch {
      setNotice('The message could not be sent. Try again later.'); setFailed(true)
    } finally { sending.current = false; setBusy(false) }
  }

  return <div className={styles.panel}>
    <h3>Leave a message</h3>
    <form onSubmit={(event) => void send(event)} aria-describedby={`${formId}-note`}>
      <label className={styles.field} htmlFor={`${formId}-from`}>From (optional)
        <input id={`${formId}-from`} name="from" type="text" maxLength={120} value={from} disabled={busy} onChange={(event) => setFrom(event.target.value)} />
      </label>
      <label className={styles.field} htmlFor={`${formId}-message`}>Message
        <textarea id={`${formId}-message`} name="message" rows={6} minLength={10} maxLength={2_000} required value={message} disabled={busy} onChange={(event) => setMessage(event.target.value)} />
      </label>
      <div className={styles.honeypot} aria-hidden="true">
        <label htmlFor={`${formId}-website`}>Website
          <input id={`${formId}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
        </label>
      </div>
      <button className="btn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</button>
      {notice && <p className={failed ? styles.error : styles.notice} role={failed ? 'alert' : 'status'}>{notice}</p>}
    </form>
    <p id={`${formId}-note`} className={styles.note}>Only the wallet that owns this agent can read what you send. Open Agent stores the message until the owner reads it here. Do not send secrets or keys.</p>
  </div>
}

function OwnerInbox({ agentId, endpoint, notSetUp }: { agentId: string; endpoint: string; notSetUp(): void }) {
  const { address, provider, connect, error } = useWallet()
  const [messages, setMessages] = useState<StoredInboxMessage[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const reading = useRef(false)
  const active = useRef(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => {
    active.current = true
    return () => { active.current = false; controller.current?.abort() }
  }, [])

  async function read() {
    if (!address || !provider || reading.current) return
    reading.current = true
    setBusy(true); setNotice(''); setMessages(null)
    const abort = new AbortController()
    controller.current = abort
    let signed = false
    try {
      const ts = Math.floor(Date.now() / 1000)
      const wallet = createWalletClient({ account: address as Address, chain: bsc, transport: custom(provider) })
      await ensureBscChain(wallet)
      if (!active.current) return
      const sig = await wallet.signMessage({ message: readChallenge(agentId, address, ts) })
      signed = true
      if (!active.current) return
      const query = new URLSearchParams({ address, ts: String(ts), sig })
      const response = await fetch(`${endpoint}?${query}`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: abort.signal })
      const result: unknown = await response.json()
      if (!active.current) return
      if (response.status === 503 && errorText(result, '') === NOT_SET_UP) { notSetUp(); return }
      if (!response.ok) { setNotice(errorText(result, 'The inbox could not be read. Try again later.')); return }
      if (!result || typeof result !== 'object' || !('messages' in result) || !Array.isArray(result.messages) || result.messages.length > 50) throw new Error('Unreadable inbox')
      const clean = result.messages.map((item: unknown): StoredInboxMessage => {
        if (!item || typeof item !== 'object' || !('at' in item) || typeof item.at !== 'string' || !Number.isFinite(Date.parse(item.at)) || !('from' in item) || !('message' in item)) throw new Error('Unreadable inbox')
        const parsed = parseMessage({ from: item.from, message: item.message })
        if ('error' in parsed) throw new Error('Unreadable inbox')
        return { at: item.at, ...parsed }
      })
      setMessages(clean)
    } catch {
      if (active.current) setNotice(signed ? 'The inbox could not be read. Try again later.' : 'The wallet did not sign the request. Try again when you are ready.')
    } finally {
      reading.current = false
      if (active.current) setBusy(false)
    }
  }

  return <div className={styles.panel}>
    <h3>Owner: read the inbox</h3>
    <p className={styles.note}>An Agentic Wallet does not connect to websites, so reading needs an ordinary wallet that owns the agent.</p>
    {address ? <button className="btn" type="button" disabled={busy || !provider} onClick={() => void read()}>{busy ? 'Sign in your wallet, then wait…' : 'Sign to read the inbox'}</button> :
      <button className="btn" type="button" onClick={() => void connect()}>Connect wallet to read</button>}
    {notice && <p className={styles.error} role="alert">{notice}</p>}
    {error && <p className={styles.error} role="alert">The wallet could not connect. Try again.</p>}
    {messages?.length === 0 && <p className={styles.notice} role="status">No messages yet.</p>}
    {messages && messages.length > 0 && <ul className={styles.messages}>{messages.map((message, index) => <li key={`${message.at}-${index}`}>
      <time dateTime={message.at}>{new Date(message.at).toLocaleString()}</time>
      <p className={styles.from}>From: {message.from || 'Not provided'}</p>
      <p className={styles.message}>{message.message}</p>
    </li>)}</ul>}
  </div>
}
