import { notFound } from 'next/navigation'
import { ConsoleShell } from '@/components/console/ConsoleShell'
import { agentEmailAlias } from '@/lib/agentEmailAlias'
import { agentIdOk } from '@/lib/inbox'
import { getAgentOnChain } from '@/lib/directory/chain'
import { getAgentRecord } from '@/lib/directory/results'
import { mapDirectoryRow } from '@/lib/directory/rows'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Agent console · Open Agent', robots: { index: false, follow: false } }
export default async function ConsolePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!agentIdOk(id)) notFound()
  const canonical = BigInt(id).toString()
  const record = await getAgentRecord(canonical).catch(() => null) ?? await getAgentOnChain(canonical).catch(() => null)
  if (!record) notFound()
  const row = mapDirectoryRow(record)
  const registeredWallet = typeof record.erc8004__agentWallet === 'string' && /^0x[0-9a-fA-F]{40}$/.test(record.erc8004__agentWallet.trim()) && !/^0x0{40}$/i.test(record.erc8004__agentWallet.trim()) ? record.erc8004__agentWallet.trim() : ''
  const emailAlias = await agentEmailAlias({ owner: row.owner, agentWallet: registeredWallet, agentId: canonical })
  return <ConsoleShell emailAlias={emailAlias} agentId={canonical} name={row.name} image={row.image} owner={row.owner} agentWallet={registeredWallet} composeEnabled={process.env.MAIL_COMPOSE !== 'off'} emailEnabled={!!process.env.RESEND_WEBHOOK_SECRET} />
}
