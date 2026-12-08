'use client'

import { type AgentService } from '@/lib/register'

export function ServicesEditor({ services, onChange }: { services: AgentService[]; onChange(services: AgentService[]): void }) {
  const update = (index: number, patch: Partial<AgentService>) =>
    onChange(services.map((service, i) => (i === index ? { ...service, ...patch } : service)))
  return (
    <div className="service-editor">
      {!services.length && (
        <div className="register-empty">
          <strong>Connect your agent to other apps</strong>
          <p>Add an MCP server, an A2A agent card, or a custom endpoint. You can also continue without a service.</p>
        </div>
      )}
      {services.map((service, i) => (
        <fieldset className="service-row" key={i}>
          <legend>Service {i + 1}</legend>
          <div className="service-row-head">
            <label className="field">
              <span>Type</span>
              <select value={service.type} onChange={(e) => update(i, { type: e.target.value as AgentService['type'] })}>
                <option>MCP</option>
                <option>A2A</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            <button
              className="text-button"
              type="button"
              aria-label={`Remove service ${i + 1}`}
              onClick={() => onChange(services.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </div>
          {service.type === 'custom' && (
            <label className="field">
              <span>Service name</span>
              <input maxLength={40} value={service.name} onChange={(e) => update(i, { name: e.target.value })} placeholder="Support API" />
            </label>
          )}
          <label className="field">
            <span>Endpoint</span>
            <input
              type="url"
              value={service.endpoint}
              onChange={(e) => update(i, { endpoint: e.target.value })}
              placeholder={service.type === 'A2A' ? 'https://example.com/.well-known/agent-card.json' : 'https://example.com/mcp'}
            />
            <small>Use a public https:// address.</small>
          </label>
          {service.type !== 'custom' && (
            <label className="field">
              <span>
                {service.type === 'MCP' ? 'Tools' : 'Skills'} <small>(optional)</small>
              </span>
              <input
                value={service.capabilities}
                onChange={(e) => update(i, { capabilities: e.target.value })}
                placeholder={service.type === 'MCP' ? 'analyze_data, generate_report' : 'research, summarize'}
              />
              <small>Separate entries with commas.</small>
            </label>
          )}
        </fieldset>
      ))}
      <button
        className="btn btn-ghost"
        type="button"
        disabled={services.length >= 12}
        onClick={() => onChange([...services, { type: 'MCP', name: '', endpoint: '', capabilities: '' }])}
      >
        + Add service
      </button>
      {services.length >= 12 && <p className="hint">You can add up to 12 services.</p>}
    </div>
  )
}
