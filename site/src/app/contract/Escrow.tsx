'use client'

import { useEffect, useRef, useState } from 'react'
import { createWalletClient, custom, decodeFunctionData, erc20Abi, formatUnits, keccak256, stringToHex, zeroAddress, type Address, type Hex } from 'viem'
import { bsc } from 'viem/chains'

import { BscScanLink } from '@/components/BscScan'
import { CopyText } from '@/components/CopyText'
import { MAX_AGREEMENT_BYTES, parseOrderFile, verifyOrder, type OrderVerification, type WorkOrderFile } from '@/lib/agreement'
import { APEX, commerceAbi, policyAbi, routerAbi } from '@/lib/bsc/apex'
import { client, TOKENS } from '@/lib/bsc/config'
import { canResumeFunding, cancelCall, createJobCall, disputeCall, escrowPlan, fundingCall, jobIdFromReceipt, jobView, matchesOrder, nextFundingStep, refundCall, sameAddress, settleCall, submitCall, usesRouter, type EscrowCall, type EscrowPlan } from '@/lib/bsc/escrow'
import { ensureBscChain } from '@/lib/register'
import { useWallet } from '@/wallet'

import styles from './contract.module.css'
import css from './escrow.module.css'

const writeAbi = [...commerceAbi, ...routerAbi, ...policyAbi, ...erc20Abi].filter((item) => item.type === 'function' && item.stateMutability === 'nonpayable')
const seconds = () => BigInt(Math.floor(Date.now() / 1000))
const date = (value: bigint) => {
  const milliseconds = Number(value) * 1000
  return Number.isFinite(milliseconds) && Math.abs(milliseconds) <= 8.64e15 ? new Date(milliseconds).toISOString().replace('T', ' ').replace('.000Z', ' UTC') : 'Outside the supported date range'
}
const errorText = (error: unknown) => error instanceof Error ? ((error as { shortMessage?: string }).shortMessage ?? error.message) : 'The request failed. Try again.'
const verified = (result: OrderVerification | null) => result?.clientSignature === 'valid' && result.providerSignature === 'valid' && result.providerControlsAgent === true
const tokenName = (token: Address) => Object.entries(TOKENS).find(([address]) => sameAddress(address, token))?.[1]
const labels = { create: 'Create job', register: 'Register dispute policy', budget: 'Set budget', approve: 'Approve exact amount', fund: 'Fund', cancel: 'Cancel', submit: 'Mark as delivered', dispute: 'Dispute', settle: 'Settle', refund: 'Send the money back to the client' }
type Action = keyof typeof labels

async function readTrust(token: Address) {
  const [fee, paused, owner, supported, routerPaused, disputeWindow] = await Promise.all([
    client.readContract({ address: APEX.commerce, abi: commerceAbi, functionName: 'platformFeeBP' }),
    client.readContract({ address: APEX.commerce, abi: commerceAbi, functionName: 'paused' }),
    client.readContract({ address: APEX.commerce, abi: commerceAbi, functionName: 'owner' }),
    client.readContract({ address: APEX.commerce, abi: commerceAbi, functionName: 'isPaymentTokenSupported', args: [token] }),
    client.readContract({ address: APEX.router, abi: routerAbi, functionName: 'paused' }),
    client.readContract({ address: APEX.policy, abi: policyAbi, functionName: 'disputeWindow' }),
  ])
  return { token, fee, paused, owner, supported, routerPaused, disputeWindow }
}
type Trust = Awaited<ReturnType<typeof readTrust>>

async function readJob(id: bigint) {
  const block = await client.getBlock()
  const blockNumber = block.number
  const [job, token, policy, window, verdict, disputed, paused, routerPaused] = await Promise.all([
    client.readContract({ address: APEX.commerce, abi: commerceAbi, functionName: 'getJob', args: [id], blockNumber }),
    client.readContract({ address: APEX.commerce, abi: commerceAbi, functionName: 'jobPaymentToken', args: [id], blockNumber }),
    client.readContract({ address: APEX.router, abi: routerAbi, functionName: 'jobPolicy', args: [id], blockNumber }),
    client.readContract({ address: APEX.policy, abi: policyAbi, functionName: 'disputeWindow', blockNumber }),
    client.readContract({ address: APEX.policy, abi: policyAbi, functionName: 'check', args: [id, '0x'], blockNumber }),
    client.readContract({ address: APEX.policy, abi: policyAbi, functionName: 'disputed', args: [id], blockNumber }),
    client.readContract({ address: APEX.commerce, abi: commerceAbi, functionName: 'paused', blockNumber }),
    client.readContract({ address: APEX.router, abi: routerAbi, functionName: 'paused', blockNumber }),
  ])
  if (job.id !== id || sameAddress(job.client, zeroAddress)) throw new Error('This escrow job does not exist.')
  const allowance = job.status === 0 && tokenName(token) ? await client.readContract({ address: token, abi: erc20Abi, functionName: 'allowance', args: [job.client, APEX.commerce], blockNumber }) : 0n
  return { job, token, policy, window, verdict: verdict[0], disputed, allowance, paused, routerPaused, now: block.timestamp }
}
type Snapshot = Awaited<ReturnType<typeof readJob>>

const knownPolicy = (s: Snapshot) => sameAddress(s.policy, APEX.policy)

function AgenticCall({ call }: { call: EscrowCall }) {
  return <details className={css.calldata}>
    <summary>With a Binance Agentic Wallet</summary>
    <p>An Agentic Wallet cannot connect to a website. Use this call in Developer Mode.</p>
    <p>--to</p><CopyText text={call.to} />
    <p>--inputData</p><CopyText text={call.data} />
    <p>Run <code>baw contract-call preview --binanceChainId 56 --from &lt;your wallet&gt; --to {call.to} --value 0 --inputData {call.data} --json</code>, read the preview, then <code>baw contract-call execute --requestId &lt;id&gt; --json</code>. Needs Developer Mode.</p>
    <p>After execution, refresh the job below. For a new job, take its id from the commerce contract’s JobCreated receipt log.</p>
  </details>
}

function TrustBox({ trust, refundAt, accepted, onAccept }: { trust: Trust; refundAt: bigint; accepted: boolean; onAccept(value: boolean): void }) {
  return <div className={styles.verdict}>
    <h4>Read before using escrow</h4>
    <p>This escrow is BNB Chain&apos;s contract (APEX, an ERC-8183 draft), not Open Agent&apos;s. Open Agent holds nothing.</p>
    <p>It is upgradeable. A 2-of-3 multisig can change its code, pause payouts and set a fee of up to 10% at any time, with no delay. Refunds after expiry cannot be paused.</p>
    <p>Fee today: {formatUnits(trust.fee, 2)}%.</p>
    <p>No audit report is published.</p>
    <p>If you do not dispute within 7 days of delivery, the agent is paid automatically. A dispute refunds you only if 3 of the 5 reviewers chosen by the contract&apos;s operator vote to reject within those 7 days.</p>
    <p>Once funded you cannot cancel. If the agent never delivers, anyone can send your money back after {date(refundAt)}.</p>
    <dl className={styles.details}>
      <dt>Escrow contract</dt><dd><BscScanLink kind="address" value={APEX.commerce} /></dd>
      <dt>Current owner</dt><dd><BscScanLink kind="address" value={trust.owner} /></dd>
      <dt>Escrow paused</dt><dd>{trust.paused ? 'Yes' : 'No'}</dd>
      <dt>Router paused</dt><dd>{trust.routerPaused ? 'Yes' : 'No'}</dd>
      <dt>Token supported</dt><dd>{trust.supported ? 'Yes' : 'No'} · <BscScanLink kind="address" value={trust.token} /></dd>
    </dl>
    {(trust.paused || trust.routerPaused) && <p className="notice error" role="alert">Funding is blocked because the escrow or router is paused.</p>}
    {!trust.supported && <p className="notice error" role="alert">Funding is blocked because this token is no longer supported.</p>}
    <label className={css.check}><input type="checkbox" checked={accepted} onChange={(event) => onAccept(event.target.checked)} /> I have read this</label>
  </div>
}

export default function Escrow() {
  const { address, provider, connect, error: walletError } = useWallet()
  const [file, setFile] = useState<WorkOrderFile | null>(null)
  const [result, setResult] = useState<OrderVerification | null>(null)
  const [plan, setPlan] = useState<EscrowPlan | null>(null)
  const [planError, setPlanError] = useState('')
  const [trust, setTrust] = useState<Trust | null>(null)
  const [accepted, setAccepted] = useState(false)
  const [jobInput, setJobInput] = useState('')
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [delivery, setDelivery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [transactions, setTransactions] = useState<{ action: string; hash: Hex }[]>([])
  const [now, setNow] = useState(0n)
  const working = useRef(false)
  const generation = useRef(0)
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('job')
    if (id && /^\d{1,78}$/.test(id)) setJobInput(id)
    setNow(seconds())
    const timer = setInterval(() => setNow(seconds()), 10_000)
    return () => { generation.current++; clearInterval(timer) }
  }, [])

  async function task(work: () => Promise<void>) {
    if (working.current) return
    working.current = true; setBusy(true); setError(''); setNote('Reading BNB Chain…')
    try { await work() } catch (error) { setError(errorText(error)); setNote('') }
    finally { working.current = false; setBusy(false) }
  }

  async function loadFile(selected?: File) {
    if (!selected) return
    await task(async () => {
      const attempt = generation.current
      setFile(null); setPlan(null); setPlanError(''); setResult(null); setAccepted(false); setTrust(null)
      if (selected.size > MAX_AGREEMENT_BYTES) throw new Error('Choose a work order JSON file no larger than 20 KB.')
      const parsed = parseOrderFile(await selected.text())
      const checked = await verifyOrder(parsed, { client })
      if (attempt !== generation.current) return
      setFile(parsed); setResult(checked)
      const block = await client.getBlock()
      const proposed = escrowPlan(parsed.order, block.timestamp)
      if (typeof proposed === 'string') {
        setPlanError(proposed)
        // Historical files still identify an existing job, but cannot start/continue funding.
        const historical = escrowPlan(parsed.order, BigInt(Date.parse(`${parsed.order.deadline}T23:59:59Z`) / 1000))
        if (typeof historical !== 'string') {
          setPlan(historical)
          setTrust(await readTrust(snapshot?.token ?? historical.token))
        }
        setNote('Work order checked. Funding is unavailable.'); return
      }
      setPlan(proposed)
      setTrust(await readTrust(snapshot?.token ?? proposed.token))
      setNote('Work order checked. Review the terms below before sending a transaction.')
    })
  }

  async function loadJob() {
    await task(async () => {
      setSnapshot(null); setAccepted(false); setDelivery(''); setTrust(null)
      if (!/^[0-9]{1,78}$/.test(jobInput) || BigInt(jobInput) === 0n || BigInt(jobInput) >= 2n ** 256n) throw new Error('Enter a positive escrow job id within the uint256 limit.')
      const fresh = await readJob(BigInt(jobInput))
      setSnapshot(fresh); setNow(fresh.now)
      setTrust(await readTrust(fresh.token))
      setNote('Job read from BNB Chain. Refresh to check for new transactions.')
    })
  }

  async function transact(action: Action, shown: EscrowCall) {
    if (!address || !provider) return
    await task(async () => {
      const account = address as Address
      const wallet = createWalletClient({ account, chain: bsc, transport: custom(provider) })
      await ensureBscChain(wallet)
      if (!sameAddress((await wallet.getAddresses())[0], account)) throw new Error('Your wallet changed. Reconnect and review this step again.')
      const funding = ['create', 'register', 'budget', 'approve', 'fund'].includes(action)
      let fresh = snapshot ? await readJob(snapshot.job.id) : null
      let call = shown
      if (funding) {
        if (!file || !accepted) throw new Error('Load the signed order and read the escrow terms first.')
        const checked = await verifyOrder(file, { client }); setResult(checked)
        if (!verified(checked)) throw new Error(checked.reasons.join(' '))
        const timestamp = fresh?.now ?? (await client.getBlock()).timestamp
        const currentPlan = escrowPlan(file.order, timestamp)
        if (typeof currentPlan === 'string') { setPlanError(currentPlan); throw new Error(currentPlan) }
        if (!sameAddress(account, currentPlan.client)) throw new Error(`Connect the client wallet: ${currentPlan.client}.`)
        const liveTrust = await readTrust(currentPlan.token); setTrust(liveTrust)
        if (!trust || trust.fee !== liveTrust.fee || !sameAddress(trust.owner, liveTrust.owner) || !sameAddress(trust.token, liveTrust.token)) {
          setAccepted(false); throw new Error('The live escrow terms changed. Read them again before continuing.')
        }
        if (liveTrust.paused || liveTrust.routerPaused || !liveTrust.supported) throw new Error('Funding is blocked: the escrow or router is paused, or the token is not supported.')
        if (action === 'create') {
          if (fresh) throw new Error('A job is already loaded. Review it before creating another.')
          call = createJobCall(currentPlan)
        } else {
          if (!fresh || fresh.job.status !== 0 || !canResumeFunding(fresh, currentPlan)) throw new Error('This open job does not match the work order or its escrow rules.')
          const step = nextFundingStep({ ...fresh, plan: currentPlan })
          setSnapshot(fresh)
          if (action !== step) throw new Error(`The job changed. The next step is: ${labels[step]}.`)
          if (action === 'fund' && !matchesOrder(fresh.job, fresh.token, currentPlan)) throw new Error('The job does not match the signed work order. Funding refused.')
          call = fundingCall(step, fresh.job.id, currentPlan)
        }
      } else {
        if (!trust || !accepted) throw new Error('Read the escrow terms before continuing.')
        if (!fresh || !usesRouter(fresh.job)) throw new Error("This job does not use BNB Chain's router; Open Agent cannot explain its rules.")
        const view = jobView(fresh.job, fresh.token, fresh.now, fresh.window, fresh.verdict)
        const allowed = action === 'cancel' ? view.client.cancel && sameAddress(account, fresh.job.client)
          : action === 'submit' ? knownPolicy(fresh) && view.provider.submit && sameAddress(account, fresh.job.provider) && !!delivery.trim()
          : action === 'dispute' ? knownPolicy(fresh) && view.client.dispute && !fresh.disputed && sameAddress(account, fresh.job.client)
          : action === 'settle' ? knownPolicy(fresh) && view.anyone.settle
          : action === 'refund' && view.anyone.refund
        setSnapshot(fresh)
        if (!allowed) throw new Error('This action is no longer available for this wallet. Review the refreshed job.')
        if (action !== 'refund' && (fresh.paused || fresh.routerPaused)) throw new Error('The escrow or router is paused. Refunds after expiry remain available.')
      }
      setNote('Simulating this call before asking your wallet…')
      const decoded = decodeFunctionData({ abi: writeAbi, data: call.data })
      const { request } = await client.simulateContract({ address: call.to, abi: writeAbi, functionName: decoded.functionName, args: decoded.args, account })
      if (!sameAddress((await wallet.getAddresses())[0], account)) throw new Error('Your wallet changed. Reconnect and review this step again.')
      setNote('Review this one transaction in your wallet. It calls BNB Chain directly.')
      const hash = await wallet.writeContract(request)
      setTransactions((previous) => [...previous, { action: labels[action], hash }])
      setNote('Transaction sent. Waiting for its receipt…')
      const receipt = await client.waitForTransactionReceipt({ hash })
      if (receipt.status !== 'success') throw new Error('The transaction reverted. Refresh the job before trying again.')
      if (action === 'create') {
        const id = jobIdFromReceipt(receipt.logs)
        if (id === null) throw new Error('Transaction confirmed, but its job id could not be read. Check the linked receipt before creating another job.')
        setJobInput(id.toString())
        // Keep the id visible even if the following RPC read fails.
        setNote(`Job ${id} created. Keep this id to resume.`)
        fresh = await readJob(id)
      } else if (fresh) fresh = await readJob(fresh.job.id)
      if (fresh) { setSnapshot(fresh); setNow(fresh.now) }
      if (action === 'submit') setDelivery('')
      setNote(`${labels[action]} confirmed. ${action === 'fund' ? 'Keep the job link below.' : 'Review the next step.'}`)
    })
  }

  const view = snapshot ? jobView(snapshot.job, snapshot.token, now, snapshot.window, snapshot.verdict) : null
  const router = snapshot ? usesRouter(snapshot.job) : false
  const policy = snapshot ? knownPolicy(snapshot) : false
  const clientWallet = !!plan && sameAddress(address, plan.client)
  const deadlinePassed = !!file && now > BigInt(Date.parse(`${file.order.deadline}T23:59:59Z`) / 1000)
  const eligible = !!plan && !planError && !deadlinePassed && verified(result)
  const fundingStep = snapshot && plan && canResumeFunding(snapshot, plan) && view?.client.fund ? nextFundingStep({ ...snapshot, plan }) : null
  const fundingAction = !snapshot ? 'create' : fundingStep
  const funding: { action: Action; call: EscrowCall } | null = eligible && plan && fundingAction ? { action: fundingAction, call: fundingAction === 'create' ? createJobCall(plan) : fundingCall(fundingAction, snapshot!.job.id, plan) } : null
  const fundingBlocked = busy || !accepted || !clientWallet || !trust || trust.paused || trust.routerPaused || !trust.supported
  const management: { action: Action; call: EscrowCall; walletAllowed: boolean }[] = []
  if (snapshot && view && router) {
    if (view.client.cancel) management.push({ action: 'cancel', call: cancelCall(snapshot.job.id), walletAllowed: sameAddress(address, snapshot.job.client) })
    if (policy && view.provider.submit && delivery.trim()) management.push({ action: 'submit', call: submitCall(snapshot.job.id, keccak256(stringToHex(delivery))), walletAllowed: sameAddress(address, snapshot.job.provider) })
    if (policy && view.client.dispute && !snapshot.disputed) management.push({ action: 'dispute', call: disputeCall(snapshot.job.id), walletAllowed: sameAddress(address, snapshot.job.client) })
    if (policy && view.anyone.settle) management.push({ action: 'settle', call: settleCall(snapshot.job.id), walletAllowed: !!address })
    if (view.anyone.refund) management.push({ action: 'refund', call: refundCall(snapshot.job.id), walletAllowed: !!address })
  }

  return <section id="escrow" className={`${styles.panel} ${css.escrow}`} aria-labelledby="escrow-heading">
    <h2 id="escrow-heading">4. Escrow (optional)</h2>
    <p>The signed order stays in your browser. Your wallet calls BNB Chain&apos;s escrow directly. Each step is a separate transaction.</p>
    <div className={styles.flow}>
      <h3>Fund a work order</h3>
      <label className="field"><span>Work order JSON file · 20 KB maximum</span><input type="file" accept=".json,application/json" disabled={busy} onChange={(event) => { void loadFile(event.target.files?.[0]); event.target.value = '' }} /></label>
      {result && <div className={styles.verdict} role="status"><strong>{verified(result) ? 'Both signatures are valid and the provider currently controls the agent.' : 'Funding needs both valid signatures and current agent control.'}</strong><ul>{result.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></div>}
      {(planError || deadlinePassed) && <p className="notice error" role="alert">{planError || 'The work order deadline has already passed. Funding is unavailable.'}</p>}
      {plan && <div className={styles.flow}>
        <p>{formatUnits(plan.amount, 18)} {plan.tokenSymbol} for agent #{file?.order.agentId}. Provider wallet: <BscScanLink kind="address" value={plan.provider}>{plan.provider}</BscScanLink>.</p>
        <p>The agent must deliver by {file?.order.deadline} (end of day UTC, as signed). Refund opens on {date(plan.expiredAt)} if nothing is delivered.</p>
        <p className="hint">{trust && <>The contract allows submission until {date(plan.expiredAt - trust.disputeWindow)}. The extra day is a buffer after the signed deadline. </>}Only the work order hash goes on chain, never its scope text.</p>
      </div>}
      {trust && (snapshot || plan) && <TrustBox trust={trust} refundAt={snapshot?.job.expiredAt ?? plan!.expiredAt} accepted={accepted} onAccept={setAccepted} />}
      {file && !clientWallet && <p className="notice">To fund, connect the client wallet: {file.order.client}.</p>}
      <div className={styles.actions}><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void connect()}>{address ? 'Change wallet' : 'Connect wallet'}</button>{address && <span>Connected: {address}</span>}</div>
      {funding && <div className={styles.flow}>
        <p>Next step: {labels[funding.action]}. {funding.action === 'approve' && `Approve exactly ${formatUnits(plan!.amount, 18)} ${plan!.tokenSymbol}.`}</p>
        <div className={styles.actions}><button type="button" className="btn" disabled={fundingBlocked} onClick={() => void transact(funding.action, funding.call)}>{labels[funding.action]}</button></div>
        {trust && accepted && !trust.paused && !trust.routerPaused && trust.supported && <AgenticCall call={funding.call} />}
      </div>}
      {snapshot && plan && snapshot.job.status === 0 && !canResumeFunding(snapshot, plan) && <p className="notice error">This job cannot continue funding with the loaded order. Check its parties, token, work order hash, dates and policy.</p>}
      {snapshot && plan && snapshot.job.status === 0 && canResumeFunding(snapshot, plan) && snapshot.job.budget !== plan.amount && <p>The budget has not yet been set to the signed amount. Continue with the next step above.</p>}
      <h3>Track an escrow job</h3>
      <label className="field"><span>Escrow job id</span><input inputMode="numeric" maxLength={78} value={jobInput} disabled={busy} onChange={(event) => setJobInput(event.target.value)} /></label>
      <div className={styles.actions}><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void loadJob()}>Load / refresh job</button>{snapshot && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setSnapshot(null); setTrust(null); setAccepted(false); setJobInput(''); setNote('Choose the work order file again to create a new job.'); setPlan(null); setFile(null); setResult(null); setPlanError('') }}>Clear tracked job</button>}</div>
      {snapshot && view && <div className={styles.flow}>
        <p>Job {snapshot.job.id.toString()} · <a href={`/contract?job=${snapshot.job.id}#escrow`}>Keep this job link</a></p>
        <dl className={styles.details}>
          <dt>Status</dt><dd>{view.status}</dd>
          <dt>Client</dt><dd><BscScanLink kind="address" value={snapshot.job.client}>{snapshot.job.client}</BscScanLink></dd>
          <dt>Provider</dt><dd><BscScanLink kind="address" value={snapshot.job.provider}>{snapshot.job.provider}</BscScanLink></dd>
          <dt>Amount</dt><dd>{formatUnits(snapshot.job.budget, 18)} {tokenName(snapshot.token) ?? 'tokens (18-decimal display)'} · <BscScanLink kind="address" value={snapshot.token} /></dd>
          <dt>Work order hash</dt><dd>{view.openAgentOrder ? snapshot.job.description.slice('openagent:wo:'.length) : 'Description is not an Open Agent work order hash.'}</dd>
          <dt>Refund opens</dt><dd>{date(view.refundAt)}</dd>
          {router && policy && <><dt>Last submission</dt><dd>{date(view.lastSubmitAt)}</dd><dt>Dispute window ends</dt><dd>{view.disputeEndsAt ? date(view.disputeEndsAt) : 'No delivery submitted.'}</dd><dt>Policy verdict</dt><dd>{view.verdict ?? 'Unavailable'}</dd><dt>Disputed</dt><dd>{snapshot.disputed ? 'Yes' : 'No'}</dd></>}
        </dl>
        {file && <p className="notice">{plan && matchesOrder(snapshot.job, snapshot.token, plan) ? 'This job matches the loaded work order.' : 'This job does not fully match the loaded work order.'}</p>}
        {!router && <p className="notice error">This job does not use BNB Chain&apos;s router; Open Agent cannot explain its rules.</p>}
        {router && !policy && <p className="notice">{sameAddress(snapshot.policy, zeroAddress) ? 'No dispute policy is registered yet.' : 'This job uses another dispute policy. Open Agent cannot explain its delivery or dispute rules.'}</p>}
        {router && (snapshot.paused || snapshot.routerPaused) && <p className="notice">The escrow or router is paused. Refunds after expiry remain available.</p>}
        {router && view.client.fund && !file && <p>Load the signed work order above to continue funding.</p>}
        {router && policy && view.provider.submit && <label className="field"><span>Delivery link or note (provider only)</span><textarea rows={3} maxLength={4000} value={delivery} disabled={busy} onChange={(event) => setDelivery(event.target.value)} /><small>Only the keccak256 hash goes on chain. This text is not stored anywhere. Keep and share the delivery text yourself.</small></label>}
        {management.map(({ action, call, walletAllowed }) => <div className={styles.flow} key={action}>
          {walletAllowed && <div className={styles.actions}><button type="button" className="btn" disabled={busy || !trust || !accepted || (action !== 'refund' && (snapshot.paused || snapshot.routerPaused))} onClick={() => void transact(action, call)}>{labels[action]}</button></div>}
          {!walletAllowed && <p>{labels[action]}: {action === 'submit' ? 'provider wallet only' : action === 'cancel' || action === 'dispute' ? 'client wallet only' : 'connect any wallet'}.</p>}
          {action === 'settle' && <p>Settlement pays the agent unless the reviewers rejected.</p>}
          {trust && accepted && (action === 'refund' || (!snapshot.paused && !snapshot.routerPaused)) && <AgenticCall call={call} />}
        </div>)}
      </div>}
      {note && <p className="notice" role="status">{note}</p>}
      {(error || walletError) && <p className="notice error" role="alert">{error || walletError}</p>}
      {transactions.length > 0 && <ul className={css.transactions}>{transactions.map((tx) => <li key={tx.hash}>{tx.action}: <BscScanLink kind="tx" value={tx.hash} /></li>)}</ul>}
    </div>
  </section>
}
