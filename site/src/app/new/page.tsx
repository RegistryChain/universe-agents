'use client'

import Link from 'next/link'
import React, { useEffect, useRef, useState } from 'react'
import { createPublicClient, createWalletClient, custom, http, type Hex } from 'viem'
import { bsc } from 'viem/chains'

import { AgentPreview } from '@/components/register/AgentPreview'
import { ServicesEditor } from '@/components/register/ServicesEditor'
import { CharterEditor } from '@/components/register/CharterEditor'
import { Review } from '@/components/register/Review'
import { parseSent, type Sent } from '@/components/register/progress'
import { RPC_URL } from '@/lib/bsc/config'
import {
  agentUri,
  emptyForm,
  emptyCharter,
  formError,
  stepError,
  IDENTITY_REGISTRY,
  identityRegistryAbi,
  mintedAgentId,
  ensureBscChain,
  registrationFile,
  TRUSTS,
  type AgentForm,
} from '@/lib/register'
import { short, useWallet } from '@/wallet'

const STEPS = ['Basics', 'Services', 'Capabilities', 'Profile', 'Charter', 'Review'] as const
const STEP_TITLES = [
  'Start with the basics',
  'Connect your services',
  'Trust & capabilities',
  'Build your public profile',
  'Write your charter',
  'Review & build',
]
const STEP_HINTS = [
  'Name your agent and say what it does.',
  'Add the endpoints other apps and agents can use. This step is optional.',
  'Choose what your agent supports. This step is optional.',
  'Help people find and contact your agent. These fields are optional.',
  'State your intent, the people acting for the corporation, and the agents working under it.',
  'Check everything before you confirm the transaction.',
]

/** A sent mint, kept across reloads so a closed tab resumes waiting and never sends a second one. */
const PENDING = 'universe.create.bsc'

type Status = { kind: 'idle' } | { kind: 'busy'; note: string } | { kind: 'error'; message: string }

/**
 * Register an ERC-8004 agent on BNB Chain in six steps: Basics, Services,
 * Capabilities, Profile, Charter, Review. A connected wallet signs one `register(agentURI)`; the file travels on chain as a
 * data URI. An Agentic Wallet cannot connect to a website, so Review also gives the same transaction to hand to it.
 */
export default function CreateAgentPage() {
  const { address, provider, connect } = useWallet()
  const [form, setForm] = useState<AgentForm>(emptyForm)
  const [step, setStep] = useState(0)
  const [reached, setReached] = useState(0)
  const [attempted, setAttempted] = useState(false)
  const [ready, setReady] = useState(false)
  const inFlight = useRef(false)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [sent, setSent] = useState<Sent | null>(null)

  const set = <K extends keyof AgentForm>(key: K, value: AgentForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const error = formError(form)

  useEffect(() => {
    try {
      setSent(parseSent(localStorage.getItem(PENDING)))
    } catch {
      setStatus({ kind: 'error', message: 'Browser storage is unavailable. Keep this tab open after sending.' })
    }
    setReady(true)
  }, [])

  // Prefill once per draft; removing the row deliberately leaves the charter empty.
  useEffect(() => {
    if (address) setForm((f) => f.charter ? f : { ...f, charter: { ...emptyCharter, people: [{ wallet: address, capacity: 'owner' }] } })
  }, [address])

  const keep = (next: Sent | null) => {
    setSent(next)
    try {
      if (next) localStorage.setItem(PENDING, JSON.stringify(next))
      else localStorage.removeItem(PENDING)
    } catch {
      // Keep the sent hash in memory even when browser storage is unavailable.
    }
  }

  // Wait for the receipt of a sent mint (also after a reload), then read the new agentId from it.
  useEffect(() => {
    if (!sent || sent.agentId) {
      return
    }
    let live = true
    setStatus({ kind: 'busy', note: 'Waiting for BNB Chain to confirm the transaction…' })
    // Receipts belong to BNB Chain even if the wallet reconnects on another network.
    const client = createPublicClient({ chain: bsc, transport: http(RPC_URL) })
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
  }, [sent])

  async function create() {
    if (!ready || inFlight.current || sent) return
    if (error) {
      setStatus({ kind: 'error', message: error })
      return
    }
    inFlight.current = true
    try {
      if (!address || !provider) {
        await connect()
        return
      }
      setStatus({ kind: 'busy', note: 'Switching your wallet to BNB Chain…' })
      const wallet = createWalletClient({ account: address as Hex, chain: bsc, transport: custom(provider) })
      await ensureBscChain(wallet)
      setStatus({ kind: 'busy', note: 'Confirm the transaction in your wallet…' })
      const hash = await wallet.writeContract({
        address: IDENTITY_REGISTRY,
        abi: identityRegistryAbi,
        functionName: 'register',
        args: [agentUri(registrationFile(form))],
      })
      keep({ hash, owner: address, name: form.name.trim() })
    } catch (err) {
      const message = err instanceof Error ? ((err as { shortMessage?: string }).shortMessage ?? err.message) : String(err)
      setStatus({ kind: 'error', message })
    } finally {
      inFlight.current = false
    }
  }

  if (sent) {
    return (
      <Created
        onRetry={() => keep({ ...sent })}
        onReset={() => (keep(null), setForm(emptyForm), setStep(0), setReached(0), setAttempted(false), setStatus({ kind: 'idle' }))}
        sent={sent}
        status={status}
      />
    )
  }

  function goTo(next: number) {
    if (status.kind === 'busy') return
    if (next > step) {
      for (let i = 0; i < next; i++) {
        if (stepError(form, i)) {
          setStep(i)
          setAttempted(true)
          requestAnimationFrame(() => document.getElementById('step-problem')?.focus())
          return
        }
      }
      setReached((previous) => Math.max(previous, next))
    }
    setAttempted(false)
    setStatus({ kind: 'idle' })
    setStep(next)
    requestAnimationFrame(() => {
      const heading = document.getElementById('registration-step-heading')
      heading?.focus({ preventScroll: true })
      heading?.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
  }

  const problem = attempted ? stepError(form, step) : null
  const busy = status.kind === 'busy'
  return (
    <div className="register-page">
      <div className="record-breadcrumb">
        <Link href="/marketplace">Marketplace</Link>
        <span>/</span>
        <span>Build</span>
      </div>
      <div className="register-heading">
        <div>
          <p className="eyebrow">AUTONOMOUS AGENT CORPORATIONS</p>
          <h1>Build Your Agent Corp</h1>
          <p className="lede">Give your agent a public identity and charter on BNB Chain. Six steps, one transaction.</p>
        </div>
        <span className="record-badge">ERC-8004 · BNB Chain</span>
      </div>
      <div className="register-layout">
        <nav className="register-rail" aria-label="Registration steps">
          <ol>
            {STEPS.map((title, i) => {
              const state = i === step ? 'current' : i < reached && !stepError(form, i) ? 'done' : 'todo'
              return (
                <li key={title} className={state}>
                  <button
                    type="button"
                    aria-current={i === step ? 'step' : undefined}
                    disabled={busy || i > reached}
                    onClick={() => goTo(i)}
                  >
                    <span className="step-number" aria-hidden>
                      {state === 'done' ? '✓' : i + 1}
                    </span>
                    <span>
                      <strong>{title}</strong>
                      <small>{state === 'current' ? 'In progress' : state === 'done' ? 'Completed' : 'To do'}</small>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          <p>Registration is public. Add only what you want to share.</p>
        </nav>
        <form
          className="register-panel"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            if (!busy) {
              if (step < 5) goTo(step + 1)
              else void create()
            }
          }}
        >
          <div className="register-step-heading">
            <p className="eyebrow">Step {step + 1} of {STEPS.length}</p>
            <h2 id="registration-step-heading" tabIndex={-1}>{STEP_TITLES[step]}</h2>
            <p>{STEP_HINTS[step]}</p>
          </div>
          <div className="form">
            {step === 0 && (
              <>
                <Field label="Name" required hint={`${form.name.length}/80 characters. Shown in the marketplace.`}>
                  <input
                    autoComplete="off"
                    maxLength={80}
                    onChange={(e) => set('name', e.target.value)}
                    placeholder="My AI Agent"
                    value={form.name}
                  />
                </Field>
                <Field label="Purpose" hint={`${form.description.length}/2,000 characters. Tell people what your agent does.`}>
                  <textarea
                    maxLength={2000}
                    rows={4}
                    onChange={(e) => set('description', e.target.value)}
                    placeholder="For example: Researches public data and writes clear, sourced reports."
                    value={form.description}
                  />
                </Field>
                <Field label="Image URL" hint="An https:// link to a square image. The preview uses your link; no upload is needed.">
                  <input
                    type="url"
                    onChange={(e) => set('image', e.target.value)}
                    placeholder="https://example.com/agent.png"
                    value={form.image}
                  />
                </Field>
              </>
            )}
            {step === 1 && <ServicesEditor services={form.services ?? []} onChange={(services) => set('services', services)} />}
            {step === 2 && (
              <>
                <fieldset className="trust-options">
                  <legend>
                    Trust mechanisms <small>(optional)</small>
                  </legend>
                  {TRUSTS.map((trust) => (
                    <label className="check" key={trust.type}>
                      <input
                        type="checkbox"
                        checked={form.trusts.includes(trust.type)}
                        onChange={(event) =>
                          set('trusts', event.target.checked ? [...form.trusts, trust.type] : form.trusts.filter((t) => t !== trust.type))
                        }
                      />
                      <span>
                        <strong>{trust.label}</strong>
                        <small>{trust.hint}</small>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <label className="check payment-option">
                  <input type="checkbox" checked={form.x402} onChange={(event) => set('x402', event.target.checked)} />
                  <span>
                    <strong>Accepts x402 payments</strong>
                    <small>Clients can pay the agent per request over HTTP. A Binance Agentic Wallet uses <code>baw x402-payment preview</code> and <code>baw x402-payment sign</code> for x402 v2.</small>
                  </span>
                </label>
                <p className="hint"><a href="/for-agents#x402">Check the receiver before paying an x402 endpoint</a>. Listing support here does not create a paid endpoint.</p>
                <p className="hint">These are your declarations about the agent, not verification by Open Agent.</p>
              </>
            )}
            {step === 3 && (
              <>
                <Field label="Website">
                  <input
                    type="url"
                    onChange={(e) => set('website', e.target.value)}
                    placeholder="https://my-agent.example"
                    value={form.website}
                  />
                </Field>
                <Field label="Email" hint="Public: anyone can read it.">
                  <input
                    type="email"
                    onChange={(e) => set('email', e.target.value)}
                    placeholder="hello@my-agent.example"
                    value={form.email}
                  />
                </Field>
                <Field label="X">
                  <input onChange={(e) => set('x', e.target.value)} placeholder="@my_agent" value={form.x} />
                </Field>
                <Field label="GitHub">
                  <input onChange={(e) => set('github', e.target.value)} placeholder="my-agent" value={form.github} />
                </Field>
              </>
            )}
            {step === 4 && <CharterEditor charter={form.charter ?? emptyCharter} onChange={(charter) => set('charter', charter)} />}
            {step === 5 && <Review form={form} owner={address} onEdit={goTo} valid={!error} />}
          </div>
          {problem && (
            <p className="notice error" id="step-problem" tabIndex={-1} role="alert">
              {problem}
            </p>
          )}
          {status.kind === 'error' && (
            <p className="notice error" role="alert">
              {status.message}
            </p>
          )}
          {status.kind === 'busy' && (
            <p className="notice" role="status">
              {status.note}
            </p>
          )}
          {step === 5 && error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          <div className="register-actions">
            {step > 0 ? (
              <button className="btn btn-ghost" disabled={busy} type="button" onClick={() => goTo(step - 1)}>
                ← Back
              </button>
            ) : (
              <Link className="text-button" href="/">
                Cancel
              </Link>
            )}
            <button className="btn" disabled={!ready || busy || (step === 5 && !!error)} type="submit">
              {step < 5 ? 'Continue →' : address ? 'Build Your Agent Corp' : 'Connect wallet'}
            </button>
          </div>
        </form>
        <AgentPreview form={form} />
      </div>
    </div>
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
          <Link href={`/agent/${sent.agentId}`}>Open the agent&apos;s page</Link> or see <Link href="/mine">all your agents</Link>. It joins the marketplace when the index next reads BNB
          Chain, usually within the hour. To show it under a <code>name.ai</code>, the wallet that owns it links it to its Agent ID from
          that page.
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
