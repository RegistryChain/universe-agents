'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { type Address, createPublicClient, createWalletClient, custom, encodeFunctionData, type Hex } from 'viem'
import { bsc } from 'viem/chains'

import { BscScanLink } from '@/components/BscScan'
import { agentIdAbi, universeNamesAbi } from '@/lib/bsc/abi'
import { AGENT_ID } from '@/lib/bsc/config'
import { ensureBscChain } from '@/lib/register'
import { short, useWallet } from '@/wallet'

import { claimBlocker } from './claim'

type State = { kind: 'idle' } | { kind: 'busy'; note: string } | { kind: 'error'; message: string } | { kind: 'done' }

const errorText = (err: unknown) => (err instanceof Error ? ((err as { shortMessage?: string }).shortMessage ?? err.message) : String(err))

/**
 * Claims a name's page from a connected browser wallet: one `claim()` on BNB Chain, sent by the wallet that holds the name.
 * An Agentic Wallet never connects to a website; it uses the ways listed under this card.
 */
export function ClaimOnline({ handle, contract }: { handle: string; contract: Address }) {
  const { address, provider, connect } = useWallet()
  const router = useRouter()
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [hash, setHash] = useState<Hex | null>(null)
  const busy = state.kind === 'busy'

  async function claim() {
    if (!address || !provider) return
    const say = (note: string) => setState({ kind: 'busy', note })
    // Disable the button before the first await, so a double click cannot send two claims.
    say('Checking your wallet…')
    try {
      const account = address as Address
      const wallet = createWalletClient({ account, chain: bsc, transport: custom(provider) })
      await ensureBscChain(wallet)
      const client = createPublicClient({ chain: bsc, transport: custom(provider) })
      const held = await client.readContract({ abi: agentIdAbi, address: AGENT_ID, args: [account], functionName: 'handleOf' })
      const blocker = claimBlocker(held, handle)
      if (blocker) throw new Error(blocker)
      say(`Confirm the claim of ${handle}.ai in your wallet…`)
      const sent = await wallet.sendTransaction({ data: encodeFunctionData({ abi: universeNamesAbi, functionName: 'claim' }), to: contract, value: 0n })
      setHash(sent)
      say('Waiting for BNB Chain to confirm…')
      const receipt = await client.waitForTransactionReceipt({ hash: sent })
      if (receipt.status !== 'success') throw new Error('The claim failed on chain.')
      setState({ kind: 'done' })
      router.refresh()
    } catch (err) {
      setState({ kind: 'error', message: errorText(err) })
    }
  }

  return (
    <section className="card feature-card">
      <span className="feature-num">From this browser</span>
      <h3>Claim with a connected wallet</h3>
      <p className="card-desc">
        Connect the wallet that holds {handle}.ai and confirm one transaction. You pay only the network fee. An Agentic Wallet does not
        connect to websites: use one of the ways below.
      </p>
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
          Claimed. The page is loading; reload if it still shows this card.
        </p>
      )}
      {hash && (
        <p className="card-desc">
          <BscScanLink kind="tx" value={hash}>
            View the transaction on BscScan
          </BscScanLink>
        </p>
      )}
      <p>
        {address ? (
          <button className="btn" disabled={busy || state.kind === 'done'} onClick={() => void claim()} type="button">
            Claim {handle}.ai with {short(address)}
          </button>
        ) : (
          <button className="btn" onClick={() => void connect()} type="button">
            Connect wallet to claim
          </button>
        )}
      </p>
    </section>
  )
}
