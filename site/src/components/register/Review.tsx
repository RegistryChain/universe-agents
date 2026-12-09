'use client'

import { CharterSummary } from './CharterSummary'
import type { ReactNode } from 'react'
import { encodeFunctionData } from 'viem'
import { CopyText } from '@/components/CopyText'
import { agentUri, IDENTITY_REGISTRY, identityRegistryAbi, registrationFile, TRUSTS, type AgentForm } from '@/lib/register'

export function Review({
  form,
  owner,
  onEdit,
  valid,
}: {
  form: AgentForm
  owner: string | null
  onEdit(step: number): void
  valid: boolean
}) {
  const file = registrationFile(form)
  return (
    <div className="register-review">
      <Section title="Basics" onEdit={() => onEdit(0)}>
        <dl className="review-facts">
          <div>
            <dt>Name</dt>
            <dd className="mono-name">{file.name}</dd>
          </div>
          <div>
            <dt>Purpose</dt>
            <dd>{file.description || 'Not added'}</dd>
          </div>
          <div>
            <dt>Image</dt>
            <dd>{file.image || 'Initials'}</dd>
          </div>
        </dl>
      </Section>
      <Section title="Services" onEdit={() => onEdit(1)}>
        {file.services.length ? (
          <dl className="review-facts">
            {file.services.map((s, i) => (
              <div key={i}>
                <dt>{s.name}</dt>
                <dd>
                  {s.endpoint}
                  {s.mcpTools?.length ? <small>Tools: {s.mcpTools.join(', ')}</small> : null}
                  {s.a2aSkills?.length ? <small>Skills: {s.a2aSkills.join(', ')}</small> : null}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>No services added</p>
        )}
      </Section>
      <Section title="Trust & payments" onEdit={() => onEdit(2)}>
        <dl className="review-facts">
          <div>
            <dt>Trust</dt>
            <dd>
              {TRUSTS.filter((t) => form.trusts.includes(t.type))
                .map((t) => t.label)
                .join(', ') || 'Not declared'}
            </dd>
          </div>
          <div>
            <dt>x402</dt>
            <dd>{form.x402 ? 'Supported' : 'Not supported'}{form.x402 && <small>A Binance Agentic Wallet pays x402 v2 endpoints with <code>baw x402-payment preview</code> and <code>baw x402-payment sign</code>. <a href="/for-agents#x402">Check the receiver first</a>.</small>}</dd>
          </div>
        </dl>
      </Section>
      <Section title="Profile" onEdit={() => onEdit(3)}>
        <dl className="review-facts">
          {[
            ['Website', form.website],
            ['Email', form.email],
            ['X', form.x],
            ['GitHub', form.github],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value.trim() || 'Not added'}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section title="Charter" onEdit={() => onEdit(4)}><CharterSummary charter={file.openagent} /></Section>
      <Section title="Registration">
        <dl className="review-facts">
          <div>
            <dt>Network</dt>
            <dd>
              BNB Chain <code>56</code>
            </dd>
          </div>
          <div>
            <dt>Owner</dt>
            <dd>{owner ? <code>{owner}</code> : 'The wallet that sends the transaction'}</dd>
          </div>
          <div>
            <dt>Transaction</dt>
            <dd>
              One call to <code>register(agentURI)</code>
            </dd>
          </div>
          <div>
            <dt>Storage</dt>
            <dd>On-chain data URI</dd>
          </div>
        </dl>
      </Section>
      <details className="record-disclosure">
        <summary>Registration file · JSON</summary>
        <pre>{JSON.stringify(file, null, 2)}</pre>
      </details>
      <p className="notice">
        You pay the BNB Chain network fee. Your wallet shows the fee before you confirm. Everything in the registration file is public and
        permanent.
      </p>
      {valid && (
        <details className="record-disclosure agentic-handoff">
          <summary>Registering from an Agentic Wallet?</summary>
          <p>
            An Agentic Wallet does not connect to websites. Give your agent this transaction to preview and send on BNB Chain. Confirm it
            with your agent before it sends; the sending wallet owns the new agent.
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
              <CopyText text={encodeFunctionData({ abi: identityRegistryAbi, args: [agentUri(file)], functionName: 'register' })} />
            </dd>
          </dl>
        </details>
      )}
    </div>
  )
}

function Section({ title, onEdit, children }: { title: string; onEdit?(): void; children: ReactNode }) {
  return (
    <section className="review-section">
      <div className="review-section-head">
        <h3>{title}</h3>
        {onEdit && (
          <button className="text-button" type="button" onClick={onEdit}>
            Edit {title.toLowerCase()}
          </button>
        )}
      </div>
      {children}
    </section>
  )
}
