'use client'

import { CharterSummary } from './CharterSummary'
import { useState } from 'react'
import { isHttps, registrationFile, TRUSTS, type AgentForm } from '@/lib/register'

export function PreviewImage({ image, name }: { image: string; name: string }) {
  const [failed, setFailed] = useState('')
  const src = image.trim()
  const usable = isHttps(src)
  return (
    <div className="register-image-wrap">
      <div className="register-image">
        {usable && failed !== src ? (
          <img
            alt="Agent preview"
            src={src}
            referrerPolicy="no-referrer"
            onError={() => setFailed(src)}
            ref={(el) => {
              if (el?.complete && !el.naturalWidth) setFailed(src)
            }}
          />
        ) : (
          <span aria-hidden>{name.trim().slice(0, 2).toUpperCase() || 'AI'}</span>
        )}
      </div>
      {usable && failed === src && <small role="status">Image could not load. Check the link or use another image.</small>}
    </div>
  )
}

export function AgentPreview({ form }: { form: AgentForm }) {
  const file = registrationFile(form)
  return (
    <aside className="register-preview" aria-label="Live agent preview">
      <div className="register-preview-label">
        <span className="eyebrow">Live preview</span>
        <span className="record-badge">Draft</span>
      </div>
      <div className="register-preview-body">
        <PreviewImage image={form.image} name={form.name} />
        <h2>{form.name.trim() || 'Your agent'}</h2>
        <span className="record-badge">ERC-8004 · BNB Chain</span>
        <p className="preview-description">{form.description.trim() || 'What your agent does will appear here.'}</p>
        <div className="preview-section">
          <h3>
            Services <span>{file.services.length}</span>
          </h3>
          {file.services.length ? (
            <ul>
              {file.services.map((service, i) => (
                <li key={i}>
                  <strong>{service.name}</strong>
                  <span>{service.endpoint}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>No services added yet</p>
          )}
        </div>
        <div className="preview-section"><h3>Charter</h3><CharterSummary charter={file.openagent} /></div>
        <div className="preview-section">
          <h3>Trust &amp; payments</h3>
          <div className="record-badges">
            {TRUSTS.filter((t) => form.trusts.includes(t.type)).map((t) => (
              <span className="record-badge" key={t.type}>
                {t.label}
              </span>
            ))}
            {form.x402 && <span className="record-badge">x402 payments</span>}
          </div>
          {form.x402 && <small>A Binance Agentic Wallet pays x402 v2 endpoints with <code>baw x402-payment preview</code> and <code>baw x402-payment sign</code>. <a href="/for-agents#x402">Check the receiver first</a>.</small>}
          {!form.trusts.length && !form.x402 && <p>No mechanisms selected</p>}
          <small>Declared by the agent owner.</small>
        </div>
      </div>
      <p className="register-preview-foot">
        Your public profile takes shape as you type. Nothing is registered until you confirm the transaction.
      </p>
    </aside>
  )
}
