'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { createWalletClient, custom, zeroAddress, type Address } from 'viem'
import { bsc } from 'viem/chains'

import { AgreementError, MAX_AGREEMENT_BYTES, orderFilename, orderHash, orderTypedData, parseOrderFile, readAgentControl, validAgentId, validateOrder, verifyOrder, type OrderErrors, type OrderVerification, type WorkOrder, type WorkOrderFile } from '@/lib/agreement'
import { identityAbi, universeNamesAbi } from '@/lib/bsc/abi'
import { client, CONTRACT, IDENTITY } from '@/lib/bsc/config'
import { dataUriJson } from '@/lib/directory/chain'
import { ensureBscChain } from '@/lib/register'
import { useWallet, WalletButton } from '@/wallet'

import styles from './contract.module.css'

const deps = { client }
const sameWallet = (a: string | null, b: string) => a?.toLowerCase() === b.toLowerCase()
const errorText = (error: unknown) => error instanceof Error ? ((error as { shortMessage?: string }).shortMessage ?? error.message) : 'The request failed. Try again.'

function download(file: WorkOrderFile) {
  const text = JSON.stringify(file, null, 2)
  parseOrderFile(text)
  const href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = href; link.download = orderFilename(file.order)
  document.body.appendChild(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

/** Files never leave this browser. Only public chain reads and signature checks use RPC. */
function readFile(file: File): Promise<string> {
  if (file.size > MAX_AGREEMENT_BYTES) return Promise.reject(new Error('Choose a work order JSON file no larger than 20 KB.'))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('The file could not be read as text.'))
    reader.onerror = () => reject(new Error('The file could not be read. Choose it again.'))
    reader.onabort = () => reject(new Error('Reading the file was cancelled.'))
    reader.readAsText(file)
  })
}

export default function WorkOrders() {
  const { address, error } = useWallet()
  return <>
    <div className={styles.panel}>
      <div className={styles.actions}><WalletButton /><span>Connect to sign. Verification needs no wallet.</span></div>
      {address && <p className={styles.wallet}>Connected wallet: {address}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
    </div>
    <Draft />
    <FileStep mode="countersign" />
    <FileStep mode="verify" />
    <p className="hint">Files are read in this browser only and are never uploaded or saved by Open Agent. Public BNB Chain RPC calls check signatures and agent control. A smart-wallet check may send the order’s hash and signature to the RPC, but not the work order file. Keep your downloaded file and share it with the other party yourself.</p>
  </>
}

type Agent = { id: string; owner: Address; wallet: Address | null; name: string }

function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? <span id={id} className={styles.error} role="alert">{text}</span> : null
}

function Draft() {
  const { address, provider, connect } = useWallet()
  const [agentId, setAgentId] = useState('')
  const [agent, setAgent] = useState<Agent | null>(null)
  const [providerAddress, setProviderAddress] = useState('')
  const [scope, setScope] = useState('')
  const [amount, setAmount] = useState('')
  const [token, setToken] = useState<WorkOrder['price']['token']>('BNB')
  const [deadline, setDeadline] = useState('')
  const [errors, setErrors] = useState<OrderErrors>({})
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [signed, setSigned] = useState<WorkOrderFile | null>(null)
  const working = useRef(false)
  const sequence = useRef(0)
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('agent')
    if (id) setAgentId(id.slice(0, 78))
    return () => { sequence.current++ }
  }, [])

  async function loadAgent() {
    if (working.current) return
    if (!validAgentId(agentId)) { setErrors({ agentId: 'Enter a valid agent number using digits only.' }); return }
    const attempt = ++sequence.current
    working.current = true; setBusy(true); setErrors({}); setAgent(null); setProviderAddress(''); setSigned(null); setNote('Reading the agent from BNB Chain…')
    try {
      const [control, uri] = await Promise.all([
        readAgentControl(agentId, deps),
        client.readContract({ address: IDENTITY, abi: identityAbi, functionName: 'tokenURI', args: [BigInt(agentId)] }).catch(() => ''),
      ])
      if (attempt !== sequence.current) return
      if (!control.owner || control.owner === zeroAddress) throw new Error('Could not read this agent’s owner. Check the agent number and try again.')
      const metadata = dataUriJson(uri)
      const name = typeof metadata?.name === 'string' ? metadata.name.slice(0, 200) : ''
      setAgent({ id: agentId, owner: control.owner, wallet: control.agentWallet, name })
      setProviderAddress(control.owner); setNote('Agent loaded. Choose the provider who will sign.')
    } catch (error) { if (attempt === sequence.current) { setErrors({ agentId: errorText(error) }); setNote('') } }
    finally { working.current = false; if (attempt === sequence.current) setBusy(false) }
  }

  async function sign() {
    if (working.current || !address || !provider) return
    setErrors({}); setSigned(null); setNote('')
    let order: WorkOrder
    try {
      order = validateOrder({ version: 1, chainId: 56, agentId, provider: providerAddress, client: address, scope, price: { amount, token }, deadline, createdAt: new Date().toISOString() })
      if (!agent || agent.id !== agentId) throw new AgreementError({ agentId: 'Load this agent before signing.' })
    } catch (error) { setErrors(error instanceof AgreementError ? error.fields : { file: errorText(error) }); return }
    working.current = true; setBusy(true); setNote('Checking current agent control…')
    try {
      const check = await verifyOrder({ order }, deps)
      if (check.providerControlsAgent !== true) throw new AgreementError({ provider: check.reasons[2] })
      const wallet = createWalletClient({ account: order.client, chain: bsc, transport: custom(provider) })
      await ensureBscChain(wallet)
      if (!sameWallet((await wallet.getAddresses())[0] ?? null, order.client)) throw new Error('Your wallet changed. Review the client address and sign again.')
      setNote('Review the work, price, date and both wallets in your wallet, then sign. No payment is requested.')
      const signature = await wallet.signTypedData(orderTypedData(order))
      const file = parseOrderFile(JSON.stringify({ order, clientSignature: signature }))
      setNote('Checking the returned signature…')
      const checked = await verifyOrder(file, deps)
      if (checked.clientSignature !== 'valid') throw new Error(checked.reasons[0])
      if (checked.providerControlsAgent !== true) throw new Error(checked.reasons[2])
      download(file); setSigned(file); setNote('Signed as client. Keep the downloaded file and send it to the provider to countersign.')
    } catch (error) { setErrors(error instanceof AgreementError ? error.fields : { file: errorText(error) }); setNote('') }
    finally { working.current = false; setBusy(false) }
  }

  return <section id="draft" className={styles.panel} aria-labelledby="draft-heading">
    <h2 id="draft-heading">1. Draft</h2>
    <p>The client starts the order. The provider must be the agent’s current owner or registered agent wallet. All dates are UTC.</p>
    <form className={styles.flow} noValidate onSubmit={(event) => { event.preventDefault(); void sign() }}>
      <fieldset disabled={busy} className={styles.flow}>
        <legend>Work order details</legend>
        <label className="field"><span>Agent number</span><input value={agentId} inputMode="numeric" maxLength={78} aria-invalid={!!errors.agentId} aria-describedby="agent-error" onChange={(event) => { setAgentId(event.target.value); setAgent(null); setProviderAddress(''); setSigned(null); setNote('') }} /><FieldError id="agent-error" text={errors.agentId} /></label>
        <div className={styles.actions}><button type="button" className="btn btn-ghost" onClick={() => void loadAgent()}>Load agent</button></div>
        {agent && <>
          <dl className={styles.details}><dt>Agent name</dt><dd>{agent.name || 'No name stored in the on-chain registration.'}</dd><dt>Current owner</dt><dd>{agent.owner}</dd><dt>Agent wallet</dt><dd>{agent.wallet === zeroAddress ? 'Not set' : agent.wallet ?? 'Could not be read'}</dd></dl>
          <label className="field"><span>Provider who will sign</span><select value={providerAddress} aria-invalid={!!errors.provider} aria-describedby="provider-error" onChange={(event) => setProviderAddress(event.target.value)}><option value={agent.owner}>Owner · {agent.owner}</option>{agent.wallet && agent.wallet !== zeroAddress && !sameWallet(agent.wallet, agent.owner) && <option value={agent.wallet}>Agent wallet · {agent.wallet}</option>}</select><FieldError id="provider-error" text={errors.provider} /></label>
          <PaymentLinks agentId={agent.id} provider={providerAddress as Address} />
        </>}
        {!agent && <FieldError id="provider-error" text={errors.provider} />}
        <p>Client wallet: {address ?? 'Connect your wallet before signing.'}</p>
        <FieldError id="client-error" text={errors.client} />
        <label className="field"><span>Work to deliver</span><textarea value={scope} rows={5} maxLength={4000} aria-invalid={!!errors.scope} aria-describedby="scope-hint scope-error" onChange={(event) => setScope(event.target.value)} /><small id="scope-hint">20–2,000 characters. Use one paragraph with no line breaks.</small><FieldError id="scope-error" text={errors.scope} /></label>
        <div className={styles.grid}>
          <label className="field"><span>Agreed price</span><input value={amount} inputMode="decimal" maxLength={37} placeholder="0.01" aria-invalid={!!errors.amount} aria-describedby="amount-error" onChange={(event) => setAmount(event.target.value)} /><FieldError id="amount-error" text={errors.amount} /></label>
          <label className="field"><span>Token on BNB Chain</span><select value={token} aria-invalid={!!errors.token} aria-describedby="token-error" onChange={(event) => setToken(event.target.value as WorkOrder['price']['token'])}><option>BNB</option><option>USDT</option><option>USDC</option></select><FieldError id="token-error" text={errors.token} /></label>
        </div>
        <label className="field"><span>Delivery deadline (UTC)</span><input type="date" value={deadline} aria-invalid={!!errors.deadline} aria-describedby="deadline-error" onChange={(event) => setDeadline(event.target.value)} /><FieldError id="deadline-error" text={errors.deadline} /></label>
        <p className="hint">The creation time is recorded when you ask to sign. The price is a statement of the agreement; signing sends no money.</p>
        <div className={styles.actions}>{address ? <button type="submit" className="btn">Sign as client</button> : <button type="button" className="btn" onClick={() => void connect()}>Connect client wallet</button>}</div>
      </fieldset>
      {note && <p className="notice" role="status">{note}</p>}
      {errors.file && <p className="notice error" role="alert">{errors.file}</p>}
      {signed && <div className={styles.flow}><OrderDetails order={signed.order} /><button type="button" className="btn btn-ghost" onClick={() => download(signed)}>Download signed file again</button></div>}
    </form>
  </section>
}

function FileStep({ mode }: { mode: 'countersign' | 'verify' }) {
  const countersign = mode === 'countersign'
  const { address, provider, connect } = useWallet()
  const [file, setFile] = useState<WorkOrderFile | null>(null)
  const [result, setResult] = useState<OrderVerification | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const working = useRef(false)
  const sequence = useRef(0)
  useEffect(() => () => { sequence.current++ }, [])

  async function check(selected?: File) {
    if (!selected || working.current) return
    const attempt = ++sequence.current
    working.current = true; setBusy(true); setFile(null); setResult(null); setError(''); setNote('Reading the file and checking BNB Chain…')
    try {
      const parsed = parseOrderFile(await readFile(selected))
      if (attempt !== sequence.current) return
      setFile(parsed)
      const checked = await verifyOrder(parsed, deps)
      if (attempt !== sequence.current) return
      setResult(checked); setNote('Checked just now. Agent control and smart-wallet validity can change; check again before relying on this file.')
    } catch (error) { if (attempt === sequence.current) { setError(errorText(error)); setNote('') } }
    finally { working.current = false; if (attempt === sequence.current) setBusy(false) }
  }

  async function refresh() {
    if (!file || working.current) return
    working.current = true; setBusy(true); setError(''); setResult(null); setNote('Checking the signatures and current agent control again…')
    try { setResult(await verifyOrder(file, deps)); setNote('Checked just now.') }
    catch (error) { setError(errorText(error)); setNote('') }
    finally { working.current = false; setBusy(false) }
  }

  async function sign() {
    if (!file || !address || !provider || working.current) return
    working.current = true; setBusy(true); setError(''); setNote('Checking the client signature and current agent control again…')
    try {
      if (!sameWallet(address, file.order.provider)) throw new Error('Connect the provider wallet named in this order.')
      const checked = await verifyOrder(file, deps)
      setResult(checked)
      if (checked.clientSignature !== 'valid') throw new Error(checked.reasons[0])
      if (checked.providerControlsAgent !== true) throw new Error(checked.reasons[2])
      const wallet = createWalletClient({ account: file.order.provider, chain: bsc, transport: custom(provider) })
      await ensureBscChain(wallet)
      if (!sameWallet((await wallet.getAddresses())[0] ?? null, file.order.provider)) throw new Error('Your wallet changed. Connect the provider wallet named in this order.')
      setNote('Review every field in your wallet and sign as provider. No payment is requested.')
      const signature = await wallet.signTypedData(orderTypedData(file.order))
      const signed = parseOrderFile(JSON.stringify({ ...file, providerSignature: signature }))
      setFile(signed); setResult(null)
      const verified = await verifyOrder(signed, deps)
      setResult(verified)
      if (verified.providerSignature !== 'valid') throw new Error(verified.reasons[1])
      if (verified.clientSignature !== 'valid') throw new Error(verified.reasons[0])
      if (verified.providerControlsAgent !== true) throw new Error(verified.reasons[2])
      download(signed); setFile(signed); setNote('Both signatures are valid. Keep the downloaded file and send a copy to the client.')
    } catch (error) { setError(errorText(error)); setNote('') }
    finally { working.current = false; setBusy(false) }
  }

  const wrongWallet = !!file && !!address && !sameWallet(address, file.order.provider)
  return <section id={countersign ? 'countersign' : 'verify-order'} className={styles.panel} aria-labelledby={`${mode}-heading`}>
    <h2 id={`${mode}-heading`}>{countersign ? '2. Countersign' : '3. Verify'}</h2>
    <p>{countersign ? 'Choose the client’s file. Read every field, then connect the provider wallet it names to add your signature.' : 'Anyone can check a work order. No wallet is needed. Signatures and current agent control are checked separately.'}</p>
    <div className={styles.flow}>
      <label className="field"><span>Work order JSON file · 20 KB maximum</span><input type="file" accept=".json,application/json" disabled={busy} aria-describedby={`${mode}-error`} onChange={(event) => { void check(event.target.files?.[0]); event.target.value = '' }} /></label>
      {error && <p id={`${mode}-error`} className="notice error" role="alert">{error}</p>}
      {note && <p className="notice" role="status">{note}</p>}
      {file && <><OrderDetails order={file.order} /><PaymentLinks agentId={file.order.agentId} provider={file.order.provider} /></>}
      {result && <Verdict result={result} />}
      {wrongWallet && countersign && <p className="notice error">Connected wallet does not match the provider. Connect {file!.order.provider} to countersign.</p>}
      <div className={styles.actions}>
        {file && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void refresh()}>Check again</button>}
        {file && countersign && (!address ? <button type="button" className="btn" disabled={busy} onClick={() => void connect()}>Connect provider wallet</button> : <button type="button" className="btn" disabled={busy || wrongWallet || result?.clientSignature !== 'valid' || result?.providerControlsAgent !== true} onClick={() => void sign()}>Sign as provider</button>)}
        {file && countersign && result?.clientSignature === 'valid' && result.providerSignature === 'valid' && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => download(file)}>Download both signatures</button>}
      </div>
    </div>
  </section>
}

function OrderDetails({ order }: { order: WorkOrder }) {
  return <dl className={styles.details}>
    <dt>Format</dt><dd>Work order version {order.version}</dd>
    <dt>Network</dt><dd>BNB Chain ({order.chainId})</dd>
    <dt>Agent</dt><dd><Link href={`/agent/${order.agentId}`}>Agent #{order.agentId}</Link></dd>
    <dt>Provider wallet</dt><dd>{order.provider}</dd>
    <dt>Client wallet</dt><dd>{order.client}</dd>
    <dt>Work to deliver</dt><dd>{order.scope}</dd>
    <dt>Agreed price</dt><dd>{order.price.amount} {order.price.token}</dd>
    <dt>Deadline (UTC)</dt><dd>{order.deadline}</dd>
    <dt>Created (UTC)</dt><dd>{order.createdAt}</dd>
    <dt>Order hash</dt><dd>{orderHash(order)}</dd>
  </dl>
}

function Verdict({ result }: { result: OrderVerification }) {
  const both = result.clientSignature === 'valid' && result.providerSignature === 'valid'
  return <div className={styles.verdict} role="status">
    <strong>{both ? 'Both signatures are valid.' : 'This order does not yet have two verified signatures.'}</strong>
    <ul>{result.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
    <p className="hint">Current control is checked today, not at the signing date. Signatures do not prove work was delivered or payment was made. The creation date is signed text, not an independent timestamp.</p>
  </div>
}

function PaymentLinks({ agentId, provider }: { agentId: string; provider: Address }) {
  const [named, setNamed] = useState<{ provider: string; handle: string } | null>(null)
  useEffect(() => {
    let active = true
    if (CONTRACT && provider) {
      void client.readContract({ address: CONTRACT, abi: universeNamesAbi, functionName: 'check', args: [provider] }).then((record) => {
        if (active) setNamed(record[2] && /^[a-z0-9]{1,32}$/.test(record[1]) ? { provider, handle: record[1] } : null)
      }).catch(() => { if (active) setNamed(null) })
    }
    return () => { active = false }
  }, [provider])
  const handle = named?.provider === provider ? named.handle : null
  return <div><div className={styles.actions}><Link href={`/agent/${agentId}`}>View agent and payment options</Link>{handle && <Link href={`/pay/${handle}`}>Pay by name: {handle}.ai</Link>}</div><p className="hint">Payment is a separate step. Check the recipient on the payment page; a linked name may pay the agent wallet.</p></div>
}
