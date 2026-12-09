'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { type Address, createPublicClient, createWalletClient, custom, encodeFunctionData, type Hex } from 'viem'
import { bsc } from 'viem/chains'
import { BscScanLink } from '@/components/BscScan'
import { agentIdAbi, universeNamesAbi } from '@/lib/bsc/abi'
import { AGENT_ID } from '@/lib/bsc/config'
import { ensureBscChain } from '@/lib/register'
import { short, useWallet } from '@/wallet'
import { linkBlocker } from './link'

type State = { kind: 'idle' } | { kind: 'busy'; note: string } | { kind: 'error'; message: string } | { kind: 'done' }

export function LinkOnline({ agentId, contract, owner, agentWallet }: { agentId: string; contract: Address; owner: string; agentWallet: string }) {
  const { address, provider, connect, error } = useWallet()
  const router = useRouter()
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [hash, setHash] = useState<Hex | null>(null)
  const sending = useRef(false)
  const busy = state.kind === 'busy'
  async function link() {
    if (!address || !provider || sending.current || state.kind === 'done') return
    sending.current = true
    const say = (note: string) => setState({ kind: 'busy', note })
    say('Checking your wallet…')
    try {
      const account = address as Address
      const wallet = createWalletClient({ account, chain: bsc, transport: custom(provider) })
      await ensureBscChain(wallet)
      const client = createPublicClient({ chain: bsc, transport: custom(provider) })
      const held = await client.readContract({ abi: agentIdAbi, address: AGENT_ID, args: [account], functionName: 'handleOf' })
      const blocker = linkBlocker({ account, owner, agentWallet, held, agentId })
      if (blocker) throw new Error(blocker)
      say(`Confirm linking agent #${agentId} to ${held}.ai in your wallet…`)
      const sent = await wallet.sendTransaction({ to: contract, value: 0n, data: encodeFunctionData({ abi: universeNamesAbi, functionName: 'linkAgent', args: [BigInt(agentId)] }) })
      setHash(sent)
      say('Waiting for BNB Chain to confirm…')
      const receipt = await client.waitForTransactionReceipt({ hash: sent })
      if (receipt.status !== 'success') throw new Error('The link failed on chain.')
      setState({ kind: 'done' }); router.refresh()
    } catch (err) {
      setState({ kind: 'error', message: err instanceof Error ? ((err as { shortMessage?: string }).shortMessage ?? err.message) : String(err) })
    } finally { sending.current = false }
  }
  return <div>
    <p>{address ? <button className="btn" type="button" disabled={busy || state.kind === 'done'} onClick={() => void link()}>Link this corporation with {short(address)}</button> : <button className="btn" type="button" onClick={() => void connect()}>Connect wallet to link</button>}</p>
    {state.kind === 'busy' && <p className="notice" role="status">{state.note}</p>}
    {state.kind === 'error' && <p className="notice error" role="alert">{state.message}</p>}
    {error && <p className="notice error" role="alert">{error}</p>}
    {state.kind === 'done' && <p className="notice" role="status">Linked. The page is loading.</p>}
    {hash && <p><BscScanLink kind="tx" value={hash}>View the transaction on BscScan</BscScanLink></p>}
  </div>
}
