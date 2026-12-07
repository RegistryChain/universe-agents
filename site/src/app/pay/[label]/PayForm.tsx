'use client'

import { useState } from 'react'
import { createPublicClient, createWalletClient, custom, erc20Abi, type Address, type Hex } from 'viem'
import { bsc } from 'viem/chains'

import { BscScanLink } from '@/components/BscScan'
import { USDC, USDT } from '@/lib/bsc/config'
import { bytes, NAME_SUFFIX, parseAmount } from '@/lib/bsc/input'
import { useWallet } from '@/wallet'

import { payCalls, type Asset, type Prefill } from './calls'

const ASSETS: [Asset, string][] = [
  ['BNB', 'BNB'],
  [USDT, 'USDT'],
  [USDC, 'USDC'],
]

type State = { kind: 'idle' } | { kind: 'busy'; note: string } | { kind: 'error'; message: string } | { kind: 'done'; paid: string }

const errorText = (err: unknown) => (err instanceof Error ? ((err as { shortMessage?: string }).shortMessage ?? err.message) : String(err))

/**
 * Pays a verified name from the logged-in browser wallet on BNB Chain: `pay` for BNB, an exact approve then `payToken`
 * for USDT or USDC. `initial` (a payment request link) only fills the form; nothing is sent until the person clicks Pay.
 */
export function PayForm({ label, holder, contract, initial }: { label: string; holder: Address; contract: Address; initial: Prefill }) {
  const { address, provider, connect } = useWallet()
  const [asset, setAsset] = useState<Asset>(initial.asset)
  const [amount, setAmount] = useState(initial.amount)
  const [memo, setMemo] = useState(initial.memo)
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [txs, setTxs] = useState<{ what: string; hash: Hex }[]>([])
  const symbol = ASSETS.find(([a]) => a === asset)![1]
  const name = label + NAME_SUFFIX
  const busy = state.kind === 'busy'

  async function pay() {
    if (!address || !provider) return
    const say = (note: string) => setState({ kind: 'busy', note })
    // Disable the button before the first await, so a double click cannot start a second payment.
    say('Checking your wallet…')
    try {
      const value = parseAmount(amount)
      if (bytes(memo) > 256) throw new Error('The memo can be at most 256 bytes.')
      const account = address as Address
      const wallet = createWalletClient({ account, chain: bsc, transport: custom(provider) })
      if ((await wallet.getChainId()) !== bsc.id) {
        say('Switch your wallet to BNB Chain…')
        try {
          await wallet.switchChain({ id: bsc.id })
        } catch (err) {
          // 4902: the wallet does not know BNB Chain yet, so add it (which also switches to it).
          if ((err as { code?: number }).code !== 4902) throw err
          await wallet.addChain({ chain: bsc })
        }
        if ((await wallet.getChainId()) !== bsc.id) throw new Error('Your wallet stayed on another network. Switch it to BNB Chain to pay.')
      }
      const client = createPublicClient({ chain: bsc, transport: custom(provider) })
      const allowance =
        asset === 'BNB' ? 0n : await client.readContract({ address: asset, abi: erc20Abi, functionName: 'allowance', args: [account, contract] })
      setTxs([])
      for (const call of payCalls({ contract, label, asset, amount: value, memo, allowance })) {
        say(call.what === 'Approval' ? `Approve exactly ${amount} ${symbol} in your wallet…` : `Confirm the payment of ${amount} ${symbol} to ${name} in your wallet…`)
        const hash = await wallet.sendTransaction({ to: call.to, data: call.data, value: call.value })
        setTxs((t) => [...t, { what: call.what, hash }])
        say('Waiting for BNB Chain to confirm…')
        const receipt = await client.waitForTransactionReceipt({ hash })
        if (receipt.status !== 'success') throw new Error(`The ${call.what.toLowerCase()} failed on chain.`)
      }
      setState({ kind: 'done', paid: `${amount} ${symbol}` })
    } catch (err) {
      setState({ kind: 'error', message: errorText(err) })
    }
  }

  return (
    <section className="rent">
      <h2>Pay {name}</h2>
      <p className="notice">
        <strong>Payments are final.</strong> BNB Chain has no undo. Check that the name and the wallet{' '}
        <code style={{ overflowWrap: 'anywhere' }}>{holder}</code> are the ones you mean before you confirm. The contract sends the whole
        amount to that wallet and keeps nothing.
      </p>
      {(initial.amount || initial.memo) && (
        <p className="notice">This payment request filled in the form below. Check the currency, amount and memo before you pay.</p>
      )}
      <div className="form">
        <label className="field">
          <span>Currency</span>
          <select disabled={busy} onChange={(e) => setAsset(e.target.value as Asset)} value={asset}>
            {ASSETS.map(([a, s]) => (
              <option key={s} value={a}>
                {s}
              </option>
            ))}
          </select>
          {asset !== 'BNB' && <small>Two transactions: an approval of exactly this amount, then the payment.</small>}
        </label>
        <label className="field">
          <span>Amount</span>
          <input disabled={busy} inputMode="decimal" onChange={(e) => setAmount(e.target.value.trim())} placeholder="0.5" value={amount} />
          <small>In whole {symbol}, for example 0.5.</small>
        </label>
        <label className="field">
          <span>Memo (optional)</span>
          <input disabled={busy} maxLength={256} onChange={(e) => setMemo(e.target.value)} value={memo} />
          <small>Written on chain, anyone can read it.</small>
        </label>
      </div>
      {state.kind === 'busy' && (
        <p className="notice" role="status">
          {state.note}
        </p>
      )}
      {state.kind === 'error' && (
        <p className="notice error" role="alert">
          {state.message}
        </p>
      )}
      {state.kind === 'done' && (
        <p className="notice" role="status">
          Paid {state.paid} to {name}. The receipt is on chain.
        </p>
      )}
      {txs.length > 0 && (
        <ul>
          {txs.map((t) => (
            <li key={t.hash}>
              {t.what}:{' '}
              <BscScanLink kind="tx" value={t.hash}>
                view on BscScan
              </BscScanLink>
            </li>
          ))}
        </ul>
      )}
      <p>
        {address ? (
          <button className="btn" disabled={busy || !amount} onClick={() => void pay()} type="button">
            Pay {amount || ''} {symbol}
          </button>
        ) : (
          <button className="btn" onClick={() => void connect()} type="button">
            Log in with wallet to pay
          </button>
        )}
      </p>
    </section>
  )
}
