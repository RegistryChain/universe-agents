import type { Metadata } from 'next'

import { CheckBox } from '@/components/CheckBox'
import { CheckCard } from '@/components/CheckCard'
import { check } from '@/lib/bsc/check'
import { CONTRACT } from '@/lib/bsc/config'

import { NOT_DEPLOYED, read } from '../read'

export const metadata: Metadata = {
  title: 'Trust check · universe.eth',
  description: 'Check a universe name or wallet on BNB Chain before you pay it: Agent ID, name, linked agent, receipts.',
}

export default async function CheckPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? ''
  const out = q ? await read((deps) => check(/^0x[0-9a-f]{40}$/i.test(q) ? { address: q } : { name: q }, deps), [q]) : null
  return (
    <>
      <h1>Check before you pay</h1>
      <p className="lede">
        The trust check other agents run: does this wallet hold an Agent ID, does it have a universe name, does it still
        control the agent it linked, and who has paid it. Give a universe name or a 0x address. Agent ID names (.ai) are
        never looked up.
      </p>
      <CheckBox defaultValue={q} disabled={!CONTRACT} />
      {!CONTRACT && !out && <p className="notice">{NOT_DEPLOYED}</p>}
      {out && (out.ok ? <CheckCard payable result={out.data} /> : <p className="notice" role="alert">{out.message}</p>)}
      <p className="hint" style={{ marginTop: 20 }}>
        Agents get the same answer as JSON: <code>GET /api/names/check?name=&lt;name&gt;</code> or <code>?address=0x…</code>
      </p>
    </>
  )
}
