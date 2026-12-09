import { zeroAddress } from 'viem'
import { preferredHolder } from '@/components/agent/presentation'
import { check, type CheckResult } from '@/lib/bsc/check'
import { serverDeps } from '@/lib/bsc/config'
import { namesOf, type RowNames } from '@/lib/directory/names'
import { agentIdOk, emailAgentId, EMAIL_DOMAIN } from '@/lib/inbox'
import { resolveRecipient } from '@/lib/inboxStore'

// Server callers can reuse reads already needed by the rest of the page.
export async function agentEmailAlias(
  { owner, agentWallet, agentId }: { owner: string; agentWallet: string; agentId: string },
  reads?: { namesRead: Promise<RowNames>; trustRead: Promise<CheckResult | null> },
): Promise<string | undefined> {
  if (!process.env.RESEND_WEBHOOK_SECRET) return undefined
  const deps = reads ? null : serverDeps()
  const namesRead = reads?.namesRead ?? namesOf([owner, agentWallet])
  const trustRead = reads?.trustRead ?? (deps && owner ? check({ address: owner }, deps).catch(() => null) : Promise.resolve(null))
  return namesRead.then(async (names) => {
    const { holder, source } = preferredHolder(names, owner, agentWallet)
    const handle = holder?.handle
    if (!process.env.RESEND_WEBHOOK_SECRET || !handle || !/^[a-z0-9]{1,32}$/i.test(handle)) return undefined
    const address = `${handle.toLowerCase()}@${EMAIL_DOMAIN}`
    if (source === 'owner') {
      const trust = await trustRead
      // check() reads the same claimed-holder and current-control facts as resolve().
      if (!trust || trust.address?.toLowerCase() !== owner.toLowerCase() || trust.address === zeroAddress
        || !trust.holdsAgentId || !trust.claimed || trust.handle?.toLowerCase() !== handle.toLowerCase()
        || !trust.agentLinked || !trust.agentStillControlled || !agentIdOk(trust.agentId)
        || BigInt(trust.agentId) !== BigInt(agentId)) return undefined
      // The webhook gives numeric recipients priority over Agent ID names.
      const numericId = emailAgentId(address)
      return numericId === null || BigInt(numericId) === BigInt(agentId) ? address : undefined
    }
    // The owner check has no link facts for the agent wallet. One bounded read, alongside the other page reads.
    const recipient = await resolveRecipient(address).catch(() => null)
    return recipient !== null && BigInt(recipient) === BigInt(agentId) ? address : undefined
  }).catch(() => undefined)
}
