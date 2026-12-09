'use client'

import { useEffect, useRef, useState } from 'react'
import type { ZKPassport } from '@zkpassport/sdk'
import { CopyText } from '@/components/CopyText'
import { useWallet } from '@/wallet'
import { parseProof, SCOPE, VALIDITY, verifyProof, type ProofFile, type VerifiedProof } from './proof'
import { qrMatrix } from './qr'
import styles from './verify.module.css'

const message = (error: unknown) => error instanceof Error ? error.message : String(error)
type Phase = 'ready' | 'starting' | 'waiting' | 'arriving' | 'checking' | 'verified' | 'failed'

export default function VerifyPage() {
  const { address, connect, error } = useWallet()
  return <div className={styles.page}>
    <p className="eyebrow">Know your agent · passport proof</p>
    <h1>Prove a real person stands behind a wallet.</h1>
    <p className="lede">Present a zero-knowledge proof from your passport. Keep the proof as a file and share it when someone asks.</p>
    <p className="notice">The QR is a passport proof for <a href="https://zkpassport.id" target="_blank" rel="noopener noreferrer">the zkPassport app</a>. It is not a wallet login. An Agentic Wallet never connects here. No personal data is shown or kept by Open Agent.</p>
    <section className="card feature-card" aria-labelledby="present-proof">
      <h2 id="present-proof">Present a passport proof</h2>
      {address ? <PassportRequest key={address.toLowerCase()} address={address} /> : <><p>Connect the wallet you want to bind to the proof.</p><button type="button" className="btn" onClick={() => void connect()}>Connect wallet</button></>}
      {error && <p className="notice error" role="alert">{error}</p>}
    </section>
    <ProofChecker />
    <p className="hint">No proof is sent to an Open Agent server or saved in browser storage. The SDK exchanges encrypted messages with your phone and checks proofs in this browser using public verification data. Downloaded proofs are yours to keep. Proofs are checked for freshness over seven days. A wallet binding is not a wallet signature or a guarantee of service quality.</p>
  </div>
}

function PassportRequest({ address }: { address: string }) {
  const [phase, setPhase] = useState<Phase>('ready')
  const [note, setNote] = useState('')
  const [url, setUrl] = useState('')
  const [file, setFile] = useState<ProofFile | null>(null)
  const [verified, setVerified] = useState<VerifiedProof | null>(null)
  const run = useRef(0)
  const cleanup = useRef<(() => void) | null>(null)
  const busy = useRef(false)
  useEffect(() => () => { run.current++; cleanup.current?.() }, [])

  async function start() {
    if (busy.current) return
    busy.current = true
    const attempt = ++run.current
    cleanup.current?.()
    setFile(null); setVerified(null); setUrl(''); setNote('Preparing your passport request…'); setPhase('starting')
    let zk: ZKPassport | undefined
    let terminal = false
    const live = () => run.current === attempt && !terminal
    const fail = (reason: string) => {
      if (!live()) return
      terminal = true; busy.current = false; cleanup.current?.()
      setNote(reason); setPhase('failed'); setUrl('')
    }
    try {
      const { ZKPassport } = await import('@zkpassport/sdk')
      if (!live()) return
      const domain = window.location.hostname
      zk = new ZKPassport(domain)
      cleanup.current = () => zk?.clearAllRequests()
      const builder = await zk.request({ name: 'Open Agent', purpose: 'Prove a real person stands behind this wallet without disclosing personal data.', scope: SCOPE, mode: 'fast', validity: VALIDITY, devMode: false, verifierMode: 'local' })
      if (!live()) { zk.clearAllRequests(); return }
      const req = builder.bind('user_address', address.toLowerCase() as `0x${string}`).done()
      setUrl(req.url); setNote('Waiting for the phone. Scan with the zkPassport app.'); setPhase('waiting')
      req.onRequestReceived(() => { if (live()) { setPhase('arriving'); setNote('Request received on your phone. Approve the passport proof there.') } })
      req.onGeneratingProof(() => { if (live()) { setPhase('arriving'); setNote('Your phone is generating the proof…') } })
      req.onProofGenerated(() => { if (live()) { setPhase('arriving'); setNote('Proof arriving from your phone…') } })
      req.onReject(() => fail('The passport request was rejected on the phone.'))
      req.onError((error) => fail(error || 'The passport request failed.'))
      req.onBridgeConnectionLost(() => fail('The connection to your phone was lost. Start a new request.'))
      req.onSuccess(async ({ proofs, result }) => {
        if (!live() || !zk) return false
        setPhase('checking'); setNote('Checking the proof in this browser…'); setUrl('')
        try {
          const candidate = parseProof({ format: 'openagent-passport-proof', version: 1, wallet: address, domain, scope: SCOPE, presentedAt: new Date().toISOString(), proofs, result }, domain)
          const checked = await verifyProof(zk, candidate)
          if (!live()) return false
          terminal = true; busy.current = false
          setFile(candidate); setVerified(checked); setPhase('verified'); setNote('Passport proof verified.')
          return true
        } catch (error) { fail(message(error)); return false }
      })
    } catch (error) { zk?.clearAllRequests(); fail(message(error)) }
  }
  function cancel() {
    run.current++; cleanup.current?.(); busy.current = false
    setPhase('ready'); setNote(''); setUrl(''); setFile(null); setVerified(null)
  }
  function download() {
    if (!file) return
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
    const href = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = href; a.download = `openagent-proof-${file.wallet}.json`; a.click()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }
  const active = ['starting', 'waiting', 'arriving', 'checking'].includes(phase)
  return <div className={styles.flow}>
    <p>Wallet <CopyText text={address} /></p>
    <p className="hint">Nothing about the person is disclosed. The proof binds this wallet to this host and the Open Agent passport scope.</p>
    {note && <p className={phase === 'failed' ? 'notice error' : 'notice'} role={phase === 'failed' ? 'alert' : 'status'}>{note}</p>}
    {url && <div className={styles.request}><PassportQr value={url} /><a className="btn btn-ghost" href={url} target="_blank" rel="noreferrer">Open request in zkPassport</a><p className="hint">Passport proof QR · not a wallet login</p></div>}
    {verified && <ProofDetails value={verified} />}
    <div className={styles.actions}>
      {!active && <button className="btn" type="button" onClick={() => void start()}>{phase === 'ready' ? 'Start' : 'Start a new proof'}</button>}
      {active && <button className="btn btn-ghost" type="button" onClick={cancel}>Cancel request</button>}
      {file && <button className="btn" type="button" onClick={download}>Download proof</button>}
    </div>
  </div>
}

function PassportQr({ value }: { value: string }) {
  try {
    const matrix = qrMatrix(value)
    const path = matrix.flatMap((row, y) => row.flatMap((dark, x) => dark ? [`M${x + 4} ${y + 4}h1v1h-1z`] : [])).join('')
    return <svg className={styles.qr} viewBox="0 0 105 105" role="img" aria-label="Passport proof QR for the zkPassport app" shapeRendering="crispEdges"><rect width="105" height="105" fill="white" /><path d={path} fill="black" /></svg>
  } catch (error) { return <p className="notice">{message(error)}</p> }
}

function ProofDetails({ value }: { value: VerifiedProof }) {
  return <dl className={`record ${styles.details}`}><dt>Wallet bound by the proof</dt><dd><CopyText text={value.wallet} /></dd><dt>Checked at</dt><dd>{value.checkedAt}</dd><dt>Domain</dt><dd>{value.domain}</dd><dt>Scope</dt><dd>{value.scope}</dd><dt>Unique identifier</dt><dd><CopyText text={value.uniqueIdentifier} /></dd></dl>
}

function ProofChecker() {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [verified, setVerified] = useState<VerifiedProof | null>(null)
  const sequence = useRef(0)
  useEffect(() => () => { sequence.current++ }, [])
  async function check(file?: File) {
    if (!file) return
    const attempt = ++sequence.current
    setBusy(true); setVerified(null); setNote('Checking the proof in this browser…')
    try {
      if (file.size > 16 * 1024 * 1024) throw new Error('Proof files must be smaller than 16 MB.')
      const parsed = parseProof(JSON.parse(await file.text()), window.location.hostname)
      const { ZKPassport } = await import('@zkpassport/sdk')
      const result = await verifyProof(new ZKPassport(window.location.hostname), parsed)
      if (sequence.current === attempt) { setVerified(result); setNote('Yes · this passport proof holds for the wallet below.') }
    } catch (error) { if (sequence.current === attempt) setNote(`No · ${message(error)}`) }
    finally { if (sequence.current === attempt) setBusy(false) }
  }
  return <section className={`card feature-card ${styles.drop}`} aria-labelledby="check-proof" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void check(e.dataTransfer.files[0]) }}>
    <h2 id="check-proof">Check a proof</h2>
    <p>Drop a downloaded proof JSON here, or choose a file. No wallet connection is needed. The SDK checks the proof again, including its wallet, domain, scope and freshness.</p>
    <label className="field"><span>Proof JSON file</span><input type="file" accept=".json,application/json" disabled={busy} onChange={(e) => { void check(e.target.files?.[0]); e.target.value = '' }} /></label>
    {note && <p className={note.startsWith('No') ? 'notice error' : 'notice'} role="status">{note}</p>}
    {verified && <ProofDetails value={verified} />}
  </section>
}
