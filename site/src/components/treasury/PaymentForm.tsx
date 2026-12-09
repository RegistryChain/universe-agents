'use client'

import { useEffect, useRef, useState } from 'react'
import { createWalletClient, custom, decodeFunctionData, erc20Abi, isAddress, type Address, type Hex } from 'viem'
import { bsc } from 'viem/chains'
import { BscScanLink } from '@/components/BscScan'
import { client } from '@/lib/bsc/config'
import { allowanceModuleAbi, NATIVE, spendCall, type SafeCall } from '@/lib/bsc/safe'
import { ensureBscChain } from '@/lib/register'
import { useWallet } from '@/wallet'
import { amountInput, connectSpendingKey, errorText, paymentDecision, paymentWarning, same, utc } from './model'
import { AgenticCall, readSnapshot, type Snapshot } from './shared'
import css from './treasury.module.css'

export function PaymentForm({ snapshot, agentWallet, busy, setBusy, setSnapshot, refresh, onError }: {
  snapshot: Snapshot; agentWallet: string; busy: boolean; setBusy(value: boolean): void
  setSnapshot(value: Snapshot): void; refresh(): Promise<Snapshot>; onError(value: string): void
}) {
  const { address, provider } = useWallet()
  const [selectedToken, setToken] = useState(''), [recipient, setRecipient] = useState(''), [amount, setAmount] = useState('')
  const [note, setNote] = useState(''), [hash, setHash] = useState<Hex | null>(null)
  const [gas, setGas] = useState<{ account: string; balance: bigint } | null>(null)
  const working = useRef(false)
  const state = snapshot.state
  const key = state.status === 'ok' ? state.delegates.find((entry) => same(entry.delegate, address)) : undefined
  const limits = key?.limits ?? []
  const limit = limits.find((entry) => same(entry.tokenAddress, selectedToken)) ?? limits[0]
  const token = limit?.tokenAddress
  useEffect(() => {
    if (!address || !key) return
    let active = true
    void client.getBalance({ address: address as Address }).then((balance) => { if (active) setGas({ account: address, balance }) }, () => { if (active) setGas(null) })
    return () => { active = false }
  }, [address, !!key, snapshot.readAt])
  let call: SafeCall | null = null
  try {
    if (address && key && token && limit?.decimals === 18 && isAddress(recipient, { strict: false }) && !same(recipient, NATIVE) && amountInput(amount) > 0n) call = spendCall(state.safe, token, recipient as Address, amountInput(amount), address as Address)
  } catch { /* Incomplete inputs have no payment calldata. */ }
  const warning = paymentWarning(recipient, state.safe, address)
  async function pay() {
    if (working.current || busy || !address || !provider || !token) return
    working.current = true; setBusy(true); onError(''); setHash(null); setNote('Reading BNB Chain…')
    const signer = address as Address
    try {
      const wallet = createWalletClient({ account: signer, chain: bsc, transport: custom(provider) })
      await ensureBscChain(wallet)
      if (!same((await wallet.getAddresses())[0], signer)) throw new Error('Your wallet changed. Reconnect and review again.')
      const [fresh, balance, gasBalance] = await Promise.all([
        readSnapshot(state.safe, agentWallet),
        (same(token, NATIVE) ? client.getBalance({ address: state.safe }) : client.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [state.safe] })).catch(() => null),
        client.getBalance({ address: signer }).catch(() => null),
      ])
      setSnapshot(fresh); setGas(gasBalance === null ? null : { account: signer, balance: gasBalance })
      const decision = paymentDecision(fresh.state, signer, { token, recipient, amount }, balance, gasBalance)
      if (!decision.allowed) throw new Error(decision.message)
      const payment = spendCall(fresh.state.safe, token, decision.recipient, decision.amount, signer)
      const decoded = decodeFunctionData({ abi: allowanceModuleAbi, data: payment.data })
      if (decoded.functionName !== 'executeAllowanceTransfer') throw new Error('The payment call could not be read.')
      setNote('Simulating this payment…')
      const simulated = await client.simulateContract({ address: payment.to, abi: allowanceModuleAbi, functionName: decoded.functionName, args: decoded.args, account: signer })
      if (!same((await wallet.getAddresses())[0], signer) || await wallet.getChainId() !== 56) throw new Error('Your wallet or network changed. Review again.')
      setNote('Confirm this one transaction in your wallet…')
      const transaction = await wallet.writeContract(simulated.request)
      setHash(transaction); setNote('Waiting for the transaction receipt…')
      const receipt = await client.waitForTransactionReceipt({ hash: transaction })
      if (receipt.status !== 'success') throw new Error('The transaction reverted. Check the receipt and refresh.')
      await refresh(); setNote('Payment confirmed. State re-read from BNB Chain.')
    } catch (e) { onError(errorText(e)); setNote('') }
    finally { working.current = false; setBusy(false) }
  }
  return <section className={`record-section ${css.panel}`}>
    <h3>Pay from the treasury (as a spending key)</h3>
    {!key && <p role="status">{connectSpendingKey}</p>}
    <form onSubmit={(event) => { event.preventDefault(); void pay() }}>
      <label>Token<select disabled={busy || !key || !token} value={token ?? ''} onChange={(event) => { setToken(event.target.value); setAmount('') }}>
        {!limits.length && <option value="">No token limits</option>}
        {limits.map((entry) => <option key={entry.tokenAddress} value={entry.tokenAddress}>{entry.token}</option>)}
      </select></label>
      <div className={css.fields}>
        <label>Recipient address<input disabled={busy || !key} value={recipient} placeholder="0x…" autoComplete="off" spellCheck={false} onChange={(event) => setRecipient(event.target.value)} /></label>
        <div><label>Amount<input disabled={busy || !key} inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
          {limit && <p className={css.muted}>{limit.leftExact} {limit.token} left this period · {limit.nextResetAt === null ? 'no reset' : `resets ${utc(limit.nextResetAt)}`}</p>}
        </div>
      </div>
      <p>The connected spending key sends one transaction and pays its own BNB gas.</p>
      {same(gas?.account, address) && gas?.balance === 0n && <p role="alert">This key has no BNB for gas.</p>}
      <p>This sends real funds from the treasury to the address you type. It cannot be undone.</p>
      {warning && <p role="status">{warning}</p>}
      {note && <p role="status">{note}</p>}
      {hash && <p>Transaction: <BscScanLink kind="tx" value={hash} /></p>}
      <button className="btn" type="submit" disabled={busy || !key || !token}>Pay from the treasury</button>
    </form>
    <AgenticCall call={call} from={address ?? ''} />
  </section>
}
