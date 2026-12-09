'use client'

import { useEffect, useRef, useState } from 'react'
import { createWalletClient, custom, decodeFunctionData, erc20Abi, formatUnits, isAddress, parseUnits, type Address, type Hex } from 'viem'
import { bsc } from 'viem/chains'
import { BscScanLink } from '@/components/BscScan'
import { CopyText } from '@/components/CopyText'
import { identityAbi } from '@/lib/bsc/abi'
import { client, IDENTITY } from '@/lib/bsc/config'
import { createTreasuryCall, disableModuleCall, enableModuleCall, LIMIT_TOKENS, NATIVE, pauseKeyCall, removeDelegateCall, safeAbi, safeProxyFactoryAbi, setAllowanceCall, setupLimitsCall, spendCall, transferCall, withdrawCall, type EnforcedLimit, type LimitInput, type SafeCall } from '@/lib/bsc/safe'
import { ensureBscChain } from '@/lib/register'
import { useWallet } from '@/wallet'
import { aboveSanityMaximum, amountInput, errorText, ownerGate, periodText, same, setupStep, spendingKey, suggestedDeposit, symbols, utc, type Symbol, type TreasuryProps } from './model'
import { AgenticCall, BalanceCards, LimitBar, readSnapshot, TrustBox, useTreasury, type Snapshot } from './shared'
import { PaymentForm } from './PaymentForm'
import css from './treasury.module.css'

const writeAbi = [...safeAbi, ...safeProxyFactoryAbi, ...erc20Abi].filter((item) => item.type === 'function' && (item.stateMutability === 'payable' || item.stateMutability === 'nonpayable'))
type Build = (snapshot: Snapshot, account: Address) => SafeCall
type Run = (label: string, build: Build, shown: SafeCall, creation?: boolean) => Promise<void>
type Controls = { snapshot: Snapshot; account: Address; disabled: boolean; busy: boolean; run: Run }

function OwnerAction({ label, build, controls, creation = false, switchState }: { label: string; build: Build; controls: Controls; creation?: boolean; switchState?: boolean }) {
  let call: SafeCall | null = null, error = ''
  try { call = build(controls.snapshot, controls.account) } catch (e) { error = errorText(e) }
  return <div><button type="button" role={switchState === undefined ? undefined : "switch"} aria-checked={switchState} className="btn btn-ghost" disabled={controls.disabled || !call} onClick={() => { if (call) void controls.run(label, build, call, creation) }}>{label}</button>{error && <p className={css.muted}>{error}</p>}<AgenticCall call={call} from={controls.account} /></div>
}
function LimitsForm({ controls, agentWallet, owner, initial }: { controls: Controls; agentWallet: string; owner: string; initial?: { delegate: Address; limit: EnforcedLimit } }) {
  const [key, setKey] = useState(initial?.delegate ?? (isAddress(agentWallet, { strict: false }) && !same(agentWallet, owner) && !same(agentWallet, NATIVE) ? agentWallet : ''))
  const [amounts, setAmounts] = useState<Record<Symbol, string>>({ USDT: '', USDC: '', BNB: '', ...(initial ? { [initial.limit.token]: initial.limit.amountExact } : {}) })
  const [periods, setPeriods] = useState<Record<Symbol, number>>({ USDT: 1440, USDC: 1440, BNB: 1440, ...(initial ? { [initial.limit.token]: initial.limit.resetMinutes || 1440 } : {}) })
  const [ack, setAck] = useState(false)
  const activeSymbols = initial ? symbols.filter((symbol) => same(LIMIT_TOKENS[symbol], initial.limit.tokenAddress)) : symbols
  let limits: LimitInput[] = [], issue = '', large = false
  try {
    limits = activeSymbols.map((symbol) => ({ token: LIMIT_TOKENS[symbol], amount: amountInput(amounts[symbol] || '0'), resetMinutes: periods[symbol] }))
    if (!initial && !limits.some((limit) => limit.amount > 0n)) throw new Error('Enter a positive limit for at least one token. Blank amounts mean zero.')
    large = limits.some((limit) => aboveSanityMaximum(limit.token, limit.amount))
    if (large && !ack) throw new Error('Confirm the amount above the sanity maximum before continuing.')
  } catch (e) { issue = errorText(e) }
  const build: Build = (fresh, account) => {
    if (issue) throw new Error(issue)
    const state = fresh.state
    if (state.status !== 'ok') throw new Error('Create the treasury first.')
    const delegate = spendingKey(key, state.owners)
    if (initial) {
      if (!state.delegates.some((entry) => same(entry.delegate, delegate))) throw new Error('This key was revoked. Refresh before continuing.')
      return setAllowanceCall(state.safe, account, delegate, limits[0].token, limits[0].amount, limits[0].resetMinutes)
    }
    if (state.delegates.some((entry) => same(entry.delegate, delegate))) throw new Error('This key already exists. Change its limits in the table.')
    if (!state.moduleEnabled && state.delegates.length) throw new Error('Turn spending on before adding another key, or manage the disabled module in Safe{Wallet}.')
    return setupLimitsCall(state.safe, account, delegate, limits, state.moduleEnabled)
  }
  return <div><label>Spending key<input value={key} disabled={controls.busy || !!initial} placeholder="0x…" autoComplete="off" spellCheck={false} onChange={(e) => { setKey(e.target.value); setAck(false) }} /></label><p className={css.muted}>Keep the treasury owner and the agent&apos;s spending key apart.</p>{activeSymbols.map((symbol) => <div className={css.tokenRow} key={symbol}><strong>{symbol}{symbol === 'BNB' && <small> for gas</small>}</strong><label>{symbol} amount<input disabled={controls.busy} inputMode="decimal" value={amounts[symbol]} placeholder="0" onChange={(e) => { setAmounts({ ...amounts, [symbol]: e.target.value }); setAck(false) }} /></label><label>Period<select disabled={controls.busy} value={periods[symbol]} onChange={(e) => { setPeriods({ ...periods, [symbol]: Number(e.target.value) }); setAck(false) }}><option value={1440}>Day</option><option value={10080}>Week</option>{![1440, 10080].includes(periods[symbol]) && <option value={periods[symbol]}>{periodText(periods[symbol])}</option>}</select></label></div>)}{large && <label className={css.check}><input type="checkbox" disabled={controls.busy} checked={ack} onChange={(e) => setAck(e.target.checked)} /> I mean this amount</label>}<p className={css.muted}>Amounts above 1,000 USDT or USDC, or 0.05 BNB, per period need confirmation. BNB allowance does not prepay gas; the key needs BNB for its first transaction.</p><div className={css.review}><div><h4>Enforced on chain</h4><ul>{limits.map((limit) => <li key={limit.token}>{formatUnits(limit.amount, 18)} {symbols.find((symbol) => same(LIMIT_TOKENS[symbol], limit.token))} per period ({periodText(limit.resetMinutes)})</li>)}</ul>{initial && <p>Changing the limit keeps the amount already spent; changing the period can change when it resets.</p>}</div><div><h4>Not enforced</h4><ul><li>Who the agent pays: any address.</li><li>No expiry: revoke the key to end access.</li></ul></div></div><OwnerAction label={initial ? 'Change limit' : 'Set spending limits'} controls={controls} build={build} /></div>
}
function TransferForm({ controls, mode }: { controls: Controls; mode: 'deposit' | 'withdraw' }) {
  const [token, setToken] = useState<Symbol>('USDT'), [amount, setAmount] = useState<string | null>(null)
  const suggestion = mode === 'deposit' ? suggestedDeposit(controls.snapshot.state, token) : ''
  const build: Build = (fresh, account) => {
    if (fresh.state.status !== 'ok') throw new Error('Create the treasury first.')
    const value = amountInput(amount ?? suggestion)
    if (value === 0n) throw new Error('Enter a positive amount.')
    if (mode === 'withdraw') {
      if (!fresh.balances || value > parseUnits(fresh.balances[token], 18)) throw new Error('The treasury does not have this amount available.')
      return withdrawCall(fresh.state.safe, account, LIMIT_TOKENS[token], value)
    }
    return transferCall(LIMIT_TOKENS[token], fresh.state.safe, value)
  }
  return <div><p>{mode === 'deposit' ? 'Deposit only what the agent needs for a few periods. The suggestion is three periods of its limit.' : 'The treasury sends this amount to the connected owner. Owner withdrawals are not restricted by agent spending limits.'}</p><div className={css.fields}><label>Token<select disabled={controls.busy} value={token} onChange={(e) => { setToken(e.target.value as Symbol); setAmount(null) }}>{symbols.map((symbol) => <option key={symbol}>{symbol}</option>)}</select></label><label>Amount<input disabled={controls.busy} inputMode="decimal" value={amount ?? suggestion} onChange={(e) => setAmount(e.target.value)} /></label></div><p>Recipient: <BscScanLink kind="address" value={mode === 'deposit' ? controls.snapshot.state.safe : controls.account} /></p><OwnerAction label={mode === 'deposit' ? 'Deposit' : 'Withdraw to my wallet'} build={build} controls={controls} /></div>
}

// Ported from AgentFlare (ISC), github.com/LeoFranklin015/AgentFlare
// Per-key cap rows, the spending switch, review and funding sequence follow its wallet/apps flow.
export function WalletAndLimits(props: TreasuryProps) {
  const { address, provider, connect, error: walletError } = useWallet()
  const { safe, snapshot, setSnapshot, refresh, error: readError } = useTreasury(props)
  const [accepted, setAccepted] = useState(false), [busy, setBusy] = useState(false), [withdrawOpen, setWithdrawOpen] = useState(false)
  const [error, setError] = useState(''), [note, setNote] = useState(''), [hash, setHash] = useState<Hex | null>(null)
  const working = useRef(false)
  useEffect(() => { setAccepted(false); setError(''); setHash(null) }, [address, safe])
  const account = (address ?? (snapshot?.state.status === 'ok' ? snapshot.state.owners[0] : props.owner)) as Address
  async function run(label: string, build: Build, shown: SafeCall, creation = false) {
    if (working.current || !address || !provider) return
    working.current = true; setBusy(true); setError(''); setNote('Reading BNB Chain…')
    try {
      if (!accepted) throw new Error('Read and acknowledge the treasury rules first.')
      const signer = address as Address
      const wallet = createWalletClient({ account: signer, chain: bsc, transport: custom(provider) })
      await ensureBscChain(wallet)
      if (!same((await wallet.getAddresses())[0], signer)) throw new Error('Your wallet changed. Reconnect and review again.')
      const fresh = await readSnapshot(safe, props.agentWallet); setSnapshot(fresh)
      if (!ownerGate(fresh.state, signer, props.owner)) throw new Error('Connect the treasury owner. Treasuries with multiple owners must use Safe{Wallet}.')
      if (creation) {
        const registryOwner = await client.readContract({ address: IDENTITY, abi: identityAbi, functionName: 'ownerOf', args: [BigInt(props.agentId)] })
        if (!same(registryOwner, signer) || fresh.state.status !== 'none') throw new Error('The agent owner or treasury changed. Refresh this page.')
        const code = await client.getCode({ address: safe })
        if (code && code !== '0x') throw new Error('A treasury already exists. Refresh this page.')
      }
      const call = build(fresh, signer)
      if (!same(call.to, shown.to) || call.data !== shown.data || (call.value ?? 0n) !== (shown.value ?? 0n)) throw new Error('The chain state changed. Review the refreshed action before continuing.')
      setNote('Simulating this transaction…')
      let send: () => Promise<Hex>
      if (call.data === '0x') {
        // A plain BNB transfer has no contract function; eth_call simulates the receive path.
        await client.call({ account: signer, to: call.to, value: call.value, data: '0x' })
        const gas = await client.estimateGas({ account: signer, to: call.to, value: call.value })
        send = () => wallet.sendTransaction({ to: call.to, value: call.value, data: '0x', gas })
      } else {
        const decoded = decodeFunctionData({ abi: writeAbi, data: call.data })
        const simulated = await client.simulateContract({ address: call.to, abi: writeAbi, functionName: decoded.functionName, args: decoded.args, account: signer })
        if (simulated.result === false) throw new Error('The contract refused this transfer.')
        send = () => wallet.writeContract(simulated.request)
      }
      if (!same((await wallet.getAddresses())[0], signer) || await wallet.getChainId() !== 56) throw new Error('Your wallet or network changed. Review again.')
      setNote('Confirm this one transaction in your wallet…')
      const transaction = await send(); setHash(transaction); setNote('Waiting for the transaction receipt…')
      const receipt = await client.waitForTransactionReceipt({ hash: transaction })
      if (receipt.status !== 'success') throw new Error('The transaction reverted. Check the receipt and refresh.')
      await refresh(); setNote(`${label} confirmed. State re-read from BNB Chain.`)
    } catch (e) { setError(errorText(e)); setNote('') }
    finally { working.current = false; setBusy(false) }
  }
  if (!snapshot) return <div className={css.root}><p role="status">Reading treasury…</p>{readError && <p role="alert">{readError}</p>}</div>
  const state = snapshot.state
  const step = setupStep(state)
  const controls: Controls = { snapshot, account, busy, disabled: busy || !accepted || !ownerGate(state, address, props.owner), run }
  const safeUrl = `https://app.safe.global/home?safe=bnb:${safe}`
  const multisig = state.status === 'ok' && (state.owners.length > 1 || state.threshold > 1)
  const sampleAgent = isAddress(props.agentWallet, { strict: false }) && !same(props.agentWallet, NATIVE) && !same(props.agentWallet, props.owner) && !(state.status === 'ok' && state.owners.some((owner) => same(owner, props.agentWallet))) ? props.agentWallet as Address : state.status === 'ok' ? state.delegates[0]?.delegate : undefined
  const sample = sampleAgent ? spendCall(safe, LIMIT_TOKENS.USDT, '0x3333333333333333333333333333333333333333', parseUnits('1', 18), sampleAgent) : null
  return <div className={css.root}>
    <section className={`record-section ${css.panel}`}><div className={css.heading}><h2>{props.name} · Wallet and limits</h2><button className="btn btn-ghost" disabled={busy} onClick={() => void refresh().catch((e) => setError(errorText(e)))}>Refresh chain state</button></div><p>Open Agent holds no keys and no funds. Your wallet sends each transaction directly to BNB Chain.</p><p>Treasury address {state.status === 'none' ? '(predicted)' : ''}: <BscScanLink kind="address" value={safe} /></p><CopyText text={safe} />{state.status === 'ok' && <p><a href={safeUrl} target="_blank" rel="noreferrer">Open in Safe{'{Wallet}'}</a></p>}<p className={css.muted}>Read at {utc(snapshot.readAt)}</p>{state.status === 'ok' && <><p>{state.threshold} of {state.owners.length} owners · {state.owners.map((owner) => <span key={owner}><BscScanLink kind="address" value={owner} />{' '}</span>)}</p><BalanceCards balances={snapshot.balances} /><div className={css.actions}><a className="btn btn-ghost" href="#treasury-deposit">Deposit</a><a className="btn btn-ghost" href="#treasury-withdraw" onClick={() => setWithdrawOpen(true)}>Withdraw to my wallet</a></div>{multisig ? <p className="notice">This treasury needs {state.threshold} signatures. Make changes in <a href={safeUrl} target="_blank" rel="noreferrer">Safe{'{Wallet}'}</a>. Multiple-owner treasuries are read-only here.</p> : <p>If you lose the only owner wallet, the treasury is stuck. <a href={safeUrl} target="_blank" rel="noreferrer">Add a second owner in Safe{'{Wallet}'}</a>.</p>}</>}{!address && <button className="btn" onClick={() => void connect()}>Connect the wallet that owns this agent</button>}{address && !ownerGate(state, address, props.owner) && !multisig && !(state.status === 'ok' && state.delegates.some((key) => same(key.delegate, address))) && <p>Connect the wallet that owns this agent or treasury.</p>}</section>
    {(readError || walletError || error) && <p role="alert" className="notice error">{error || walletError || readError}</p>}{note && <p role="status">{note}</p>}{hash && <p>Transaction: <BscScanLink kind="tx" value={hash} /></p>}
    {state.status === 'ok' && state.moduleEnabled && <PaymentForm key={address ?? 'disconnected'} snapshot={snapshot} agentWallet={props.agentWallet} busy={busy} setBusy={setBusy} setSnapshot={setSnapshot} refresh={refresh} onError={setError} />}
    {step !== 'unavailable' && <TrustBox accepted={accepted} onAccept={setAccepted} />}
    {step === 'none' && <section className={`record-section ${css.panel}`}><h3>1. Create the treasury</h3><p>Create a Safe owned by your wallet. Next, choose a separate spending key and its per-token limits, then fund the treasury.</p><OwnerAction label="Create the treasury" controls={controls} creation build={(fresh, signer) => { if (fresh.state.status !== 'none') throw new Error('The treasury already exists.'); return createTreasuryCall(signer, BigInt(props.agentId)) }} /></section>}
    {state.status === 'ok' && <>
      <section className={`record-section ${css.panel}`}><h3>Spending is {state.moduleEnabled ? 'on' : 'off'}</h3><p>Switching off disables every allowance at once. Switching on restores the stored limits and spend counters; normal period resets still apply.</p><OwnerAction switchState={state.moduleEnabled} label={state.moduleEnabled ? 'Turn spending off' : 'Turn spending on'} controls={controls} build={(fresh, signer) => {
        if (fresh.state.status !== 'ok') throw new Error('Treasury unavailable.')
        if (fresh.state.moduleEnabled !== state.moduleEnabled) throw new Error('Spending state changed. Review again.')
        if (!fresh.state.moduleEnabled) return enableModuleCall(safe, signer)
        if (!fresh.predecessor) throw new Error('Module ordering could not be read. Use Safe{Wallet}.')
        return disableModuleCall(safe, signer, fresh.predecessor)
      }} /></section>
      {step === 'safe-only' && <section className={`record-section ${css.panel}`}><h3>2. Who spends, and how much</h3><LimitsForm controls={controls} agentWallet={props.agentWallet} owner={props.owner} /></section>}
      <section className={`record-section ${css.panel}`}><h3>Spending keys and caps</h3><p>Each key has its own allowances. Caps do not restrict who it pays.</p><div className={css.caps}>{state.delegates.map((key) => <article className={css.key} key={key.delegate}><div><BscScanLink kind="address" value={key.delegate} />{key.isAgentWallet && <p className="pill">this agent&apos;s wallet</p>}<p><span className="pill">{state.moduleEnabled && key.limits.some((limit) => !limit.paused) ? 'Active' : 'Paused'}</span></p><OwnerAction label="Pause key" controls={controls} build={(fresh, signer) => {
        const live = fresh.state.status === 'ok' ? fresh.state.delegates.find((entry) => same(entry.delegate, key.delegate)) : undefined
        if (!live) throw new Error('This key is no longer present.')
        return pauseKeyCall(safe, signer, key.delegate, live.limits.map((limit) => ({ token: limit.tokenAddress, resetMinutes: limit.resetMinutes })))
      }} /><OwnerAction label="Revoke key" controls={controls} build={(_fresh, signer) => removeDelegateCall(safe, signer, key.delegate)} /><p className={css.muted}>Revoking clears every allowance for this key.</p></div><div>{key.limits.map((limit) => <div key={limit.tokenAddress}><LimitBar limit={limit} enabled={state.moduleEnabled} /><span className="pill">{!state.moduleEnabled || limit.paused ? 'Paused' : 'Active'}</span><p className={css.muted}>Per period: {periodText(limit.resetMinutes)}</p>{symbols.some((symbol) => same(LIMIT_TOKENS[symbol], limit.tokenAddress)) ? <details><summary>Change {limit.token} limit</summary><LimitsForm key={`${limit.amountExact}:${limit.resetMinutes}`} controls={controls} owner={props.owner} agentWallet={props.agentWallet} initial={{ delegate: key.delegate, limit }} /></details> : <a href={safeUrl}>Manage this token in Safe{'{Wallet}'}</a>}</div>)}{!key.limits.length && <p>No token allowances set.</p>}</div></article>)}</div>{step !== 'safe-only' && <details><summary>Add a spending key</summary><LimitsForm controls={controls} agentWallet="" owner={props.owner} /></details>}</section>
      <section id="treasury-deposit" className={`record-section ${css.panel}`}><h3>3. Fund the treasury</h3><TransferForm controls={controls} mode="deposit" /><details id="treasury-withdraw" open={withdrawOpen} onToggle={(event) => setWithdrawOpen(event.currentTarget.open)}><summary>Withdraw to my wallet</summary><TransferForm controls={controls} mode="withdraw" /></details></section>
      <section className={`record-section ${css.panel}`}><h3>For the agent</h3><p>The spending key pays its own BNB gas. A Binance Agentic Wallet needs Developer Mode. No ERC-20 approval is needed.</p>{sample ? <><p>Example only: 1 USDT to placeholder 0x3333…3333. Replace the recipient and amount, then preview again.</p><CopyText text={`import { parseAbi } from 'viem';\n// walletClient uses the spending key on BNB Chain (56).\nconst { request } = await publicClient.simulateContract({\n  account: '${sampleAgent}',\n  address: '${sample.to}',\n  abi: parseAbi(['function executeAllowanceTransfer(address safe,address token,address to,uint96 amount,address paymentToken,uint96 payment,address delegate,bytes signature)']),\n  functionName: 'executeAllowanceTransfer',\n  args: ['${safe}', '${LIMIT_TOKENS.USDT}', '0x3333333333333333333333333333333333333333', 1000000000000000000n, '${NATIVE}', 0n, '${sampleAgent}', '0x']\n});\nawait walletClient.writeContract(request);`} /><AgenticCall call={sample} from={sampleAgent!} /></> : <p>Add a spending key to get a sample call.</p>}</section>
    </>}
  </div>
}
