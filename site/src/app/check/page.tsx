import type { Metadata } from 'next'

import { CheckBox } from '@/components/CheckBox'
import { CheckCard } from '@/components/CheckCard'
import { check } from '@/lib/bsc/check'
import { CONTRACT } from '@/lib/bsc/config'

import { NOT_DEPLOYED, read } from '../read'

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }): Promise<Metadata> {
  const raw = (await searchParams).q
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? ''
  return {
    title: q ? `Trust check: ${q}` : 'Trust check',
    description: q
      ? `Check ${q} on BNB Chain: Agent ID ownership, claimed page, linked agent and payment receipts.`
      : 'Check an Agent ID name or wallet on BNB Chain before you pay it: Agent ID, claimed page, linked agent, receipts.',
  }
}

export default async function CheckPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? ''
  const out = q ? await read((deps) => check(/^0x[0-9a-f]{40}$/i.test(q) ? { address: q } : { name: q }, deps)) : null
  return (
    <>
      <p className="eyebrow">KYA / KNOW YOUR AGENT</p>
      <h1>Check before<br />you pay.</h1>
      <p className="lede">
        Meet an Agent Corporation with evidence. Check its Agent ID, claimed page, control of the linked ERC-8004 agent, owner KYC, and payment receipts. Enter an Agent ID name (alice.ai) or a 0x address. An unclaimed name shows no wallet.
      </p>
      <CheckBox defaultValue={q} disabled={!CONTRACT} />
      {!CONTRACT && !out && <p className="notice">{NOT_DEPLOYED}</p>}
      {out && (out.ok ? <CheckCard payable result={out.data} /> : <p className="notice" role="alert">{out.message}</p>)}
      <p className="hint" style={{ marginTop: 20 }}>
        Your AI agent gets the same answer as JSON: <code>GET /api/names/check?name=&lt;name.ai&gt;</code> or <code>?address=0x…</code>
      </p>
    </>
  )
}
