'use client'

import Link from 'next/link'
import React, { useEffect, useState } from 'react'
import { createPublicClient, createWalletClient, custom, encodeFunctionData, http, type Hex } from 'viem'
import { bsc } from 'viem/chains'

import { CopyText } from '@/components/CopyText'
import { RPC_URL } from '@/lib/bsc/config'
import {
  agentUri,
  emptyForm,
  formError,
  IDENTITY_REGISTRY,
  identityRegistryAbi,
  mintedAgentId,
  registrationFile,
  TRUSTS,
  type AgentForm,
} from '@/lib/register'
import { short, useWallet } from '@/wallet'

const STEPS = ['Basics', 'Services', 'Capabilities', 'Profile', 'Review'] as const

/** A sent mint, kept across reloads so a closed tab resumes waiting and never sends a second one. */
const PENDING = 'universe.create.bsc'
type Sent = { hash: Hex; owner: string; name: string; agentId?: string }

type Status =
  | { kind: 'idle' }
  | { kind: 'busy'; note: string }
  | { kind: 'error'; message: string }

/**
 * Register an ERC-8004 agent on BNB Chain, in the steps of the Entity.ID app's agent form: Basics, Services,
 * Capabilities, Profile, Review. A connected wallet signs one `register(agentURI)`; the file travels on chain as a
 * data URI. An Agentic Wallet cannot connect to a website, so Review also gives the same transaction to hand to it.
 */
export default function CreateAgentPage() {
  const { address, provider, connect } = useWallet()
  const [form, setForm] = useState<AgentForm>(emptyForm)
  const [step, setStep] = useState(0)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [sent, setSent] = useState<Sent | null>(null)

  const set = <K extends keyof AgentForm>(key: K, value: AgentForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const error = formError(form)

  useEffect(() => {
    const saved = localStorage.getItem(PENDING)
    if (saved) {
      setSent(JSON.parse(saved) as Sent)
    }
  }, [])

  const keep = (next: Sent | null) => {
    setSent(next)
    if (next) {
      localStorage.setItem(PENDING, JSON.stringify(next))
    } else {
      localStorage.removeItem(PENDING)
    }
  }

  // Wait for the receipt of a sent mint (also after a reload), then read the new agentId from it.
  useEffect(() => {
    if (!sent || sent.agentId) {
      return
    }
    let live = true
    setStatus({ kind: 'busy', note: 'Waiting for BNB Chain to confirm the transaction…' })
    // The wallet may not be back yet after a reload; a public RPC reads the receipt just as well.
    const client = createPublicClient({ chain: bsc, transport: provider ? custom(provider) : http(RPC_URL) })
    client
      .waitForTransactionReceipt({ hash: sent.hash })
      .then((receipt) => {
        if (receipt.status !== 'success') {
          throw new Error('The transaction failed on chain. Nothing was created; you can try again.')
        }
        return mintedAgentId(receipt.logs, sent.owner)
      })
      .then((agentId) => {
        if (live) {
          keep({ ...sent, agentId: agentId.toString() })
          setStatus({ kind: 'idle' })
        }
      })
      .catch((err: unknown) => {
        if (live) {
          setStatus({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
        }
      })
    return () => {
      live = false
    }
  }, [sent, provider])

  async function create() {
    if (!address || !provider) {
      await connect()
      return
    }
    if (error) {
      setStatus({ kind: 'error', message: error })
      return
    }
    try {
      setStatus({ kind: 'busy', note: 'Switching your wallet to BNB Chain…' })
      const wallet = createWalletClient({ account: address as Hex, chain: bsc, transport: custom(provider) })
      if ((await wallet.getChainId()) !== bsc.id) {
        await wallet.switchChain({ id: bsc.id })
      }
      setStatus({ kind: 'busy', note: 'Confirm the transaction in your wallet…' })
      const hash = await wallet.writeContract({
        address: IDENTITY_REGISTRY,
        abi: identityRegistryAbi,
        functionName: 'register',
        args: [agentUri(registrationFile(form))],
      })
      keep({ hash, owner: address, name: form.name.trim() })
    } catch (err) {
      const message = err instanceof Error ? (err as { shortMessage?: string }).shortMessage ?? err.message : String(err)
      setStatus({ kind: 'error', message })
    }
  }

  if (sent) {
    return (
      <Created
        onRetry={() => keep({ ...sent })}
        onReset={() => (keep(null), setForm(emptyForm), setStep(0), setStatus({ kind: 'idle' }))}
        sent={sent}
        status={status}
      />
    )
  }

  return (
    <>
      <h1>Register an agent</h1>
      <p className="lede">
        Register a new ERC-8004 agent on BNB Chain. It is listed in the directory, and the wallet that owns it can link
        it to its Agent ID so it shows under its own <code>name.ai</code>.
      </p>
      <ol className="steps">
        {STEPS.map((s, i) => (
          <li className={i === step ? 'on' : ''} key={s}>
            <button onClick={() => setStep(i)} type="button">
              {i + 1}. {s}
            </button>
          </li>
        ))}
      </ol>

      <div className="form">
        {step === 0 && (
          <>
            <Field hint="Shown everywhere the agent is listed." label="Name" required>
              <input maxLength={80} onChange={(e) => set('name', e.target.value)} placeholder="My AI Agent" value={form.name} />
            </Field>
            <Field label="Description">
              <textarea
                onChange={(e) => set('description', e.target.value)}
                placeholder="In a sentence or two, what does your agent do?"
                rows={3}
                value={form.description}
              />
            </Field>
            <Field hint="An https:// link to a square image." label="Image">
              <input onChange={(e) => set('image', e.target.value)} placeholder="https://…/avatar.png" value={form.image} />
            </Field>
          </>
        )}

        {step === 1 && (
          <>
            <Field label="MCP endpoint">
              <input onChange={(e) => set('mcp', e.target.value)} placeholder="https://my-agent.example/mcp" value={form.mcp} />
            </Field>
            <Field hint="Comma-separated." label="MCP tools">
              <input onChange={(e) => set('mcpTools', e.target.value)} placeholder="analyze_data, generate_report" value={form.mcpTools} />
            </Field>
            <Field label="A2A endpoint">
              <input onChange={(e) => set('a2a', e.target.value)} placeholder="https://my-agent.example/.well-known/agent-card.json" value={form.a2a} />
            </Field>
            <Field hint="Comma-separated." label="A2A skills">
              <input onChange={(e) => set('a2aSkills', e.target.value)} placeholder="research, summarise" value={form.a2aSkills} />
            </Field>
          </>
        )}

        {step === 2 && (
          <>
            <fieldset>
              <legend>Trust models</legend>
              {TRUSTS.map((t) => (
                <label className="check" key={t.type}>
                  <input
                    checked={form.trusts.includes(t.type)}
                    onChange={(e) =>
                      set('trusts', e.target.checked ? [...form.trusts, t.type] : form.trusts.filter((x) => x !== t.type))
                    }
                    type="checkbox"
                  />
                  <span>
                    <strong>{t.label}</strong> <small>{t.hint}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="check">
              <input checked={form.x402} onChange={(e) => set('x402', e.target.checked)} type="checkbox" />
              <span>
                <strong>Accepts x402 payments</strong> <small>Clients can pay the agent per request over HTTP.</small>
              </span>
            </label>
          </>
        )}

        {step === 3 && (
          <>
            <Field label="Website">
              <input onChange={(e) => set('website', e.target.value)} placeholder="https://my-agent.example" value={form.website} />
            </Field>
            <Field hint="Public: anyone can read it." label="Email">
              <input onChange={(e) => set('email', e.target.value)} placeholder="hello@my-agent.example" value={form.email} />
            </Field>
            <Field label="X">
              <input onChange={(e) => set('x', e.target.value)} placeholder="@my_agent" value={form.x} />
            </Field>
            <Field label="GitHub">
              <input onChange={(e) => set('github', e.target.value)} placeholder="my-agent" value={form.github} />
            </Field>
          </>
        )}

        {step === 4 && (
          <>
            <dl className="record">
              <dt>Name</dt>
              <dd>{form.name.trim() || 'Not set'}</dd>
              <dt>Network</dt>
              <dd>BNB Chain</dd>
              <dt>Owner</dt>
              <dd>{address ? <code>{address}</code> : 'The wallet you connect'}</dd>
            </dl>
            <details>
              <summary>Registration file</summary>
              <pre>{JSON.stringify(registrationFile(form), null, 2)}</pre>
            </details>
            <p className="notice">
              One transaction from your wallet. You pay the BNB Chain network fee, about a cent. The file is stored on
              chain, so everything in it is public and permanent.
            </p>
            {!error && (
              <details>
                <summary>Registering from an Agentic Wallet?</summary>
                <p className="card-desc">
                  An Agentic Wallet does not connect to websites. Give your agent this transaction to preview and send
                  on BNB Chain; the wallet that sends it owns the new agent.
                </p>
                <dl className="record">
                  <dt>To</dt>
                  <dd>
                    <CopyText text={IDENTITY_REGISTRY} />
                  </dd>
                  <dt>Value</dt>
                  <dd>
                    <code>0</code>
                  </dd>
                  <dt>Data</dt>
                  <dd>
                    <CopyText
                      text={encodeFunctionData({ abi: identityRegistryAbi, args: [agentUri(registrationFile(form))], functionName: 'register' })}
                    />
                  </dd>
                </dl>
              </details>
            )}
          </>
        )}
      </div>

      {status.kind === 'error' && <p className="notice error">{status.message}</p>}
      {status.kind === 'busy' && <p className="notice">{status.note}</p>}

      <div className="pager">
        {step > 0 ? (
          <button className="btn btn-ghost" onClick={() => setStep(step - 1)} type="button">
            Back
          </button>
        ) : (
          <span />
        )}
        {step < STEPS.length - 1 ? (
          <button className="btn" onClick={() => setStep(step + 1)} type="button">
            Next
          </button>
        ) : (
          <button className="btn" disabled={status.kind === 'busy' || (!!address && !!error)} onClick={() => void create()} type="button">
            {address ? 'Register agent' : 'Connect wallet'}
          </button>
        )}
      </div>
      {step === STEPS.length - 1 && error && <p className="notice error">{error}</p>}
    </>
  )
}

function Field({ label, hint, required, children }: { label: string; hint?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="field">
      <span>
        {label}
        {required ? ' *' : ''}
      </span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  )
}

/** After the mint: the transaction, the agent's number and its page. */
function Created({ sent, status, onRetry, onReset }: { sent: Sent; status: Status; onRetry(): void; onReset(): void }) {
  return (
    <>
      <h1>{sent.agentId ? `${sent.name} is on BNB Chain` : `Registering ${sent.name}`}</h1>
      <dl className="record">
        <dt>Transaction</dt>
        <dd>
          <a href={`https://bscscan.com/tx/${sent.hash}`} rel="noreferrer" target="_blank">
            {short(sent.hash)}
          </a>
        </dd>
        <dt>ERC-8004 agent ID</dt>
        <dd>{sent.agentId ?? 'waiting for confirmation'}</dd>
      </dl>
      {status.kind === 'busy' && <p className="notice">{status.note}</p>}
      {status.kind === 'error' && <p className="notice error">{status.message}</p>}
      {sent.agentId && (
        <p className="notice">
          <Link href={`/agent/${sent.agentId}`}>Open the agent&apos;s page</Link>. It joins the directory list when the
          index next reads BNB Chain, usually within the hour. To show it under a <code>name.ai</code>, the wallet that
          owns it links it to its Agent ID from that page.
        </p>
      )}
      {status.kind === 'error' && !sent.agentId && (
        <p>
          {/* Check the same transaction again first: starting over while it is still pending would mint twice. */}
          <button className="btn" onClick={onRetry} type="button">
            Check again
          </button>{' '}
          <button className="btn btn-ghost" onClick={onReset} type="button">
            Start over
          </button>
        </p>
      )}
      {sent.agentId && (
        <p>
          <button className="btn btn-ghost" onClick={onReset} type="button">
            Register another agent
          </button>
        </p>
      )}
    </>
  )
}
