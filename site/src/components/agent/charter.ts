import { isAddress } from 'viem'
import { CAPACITIES, charterLimits, isPublicEmail, type Charter, type Person } from '@/lib/register'

const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : ''

/** Untrusted registration data: bound all fields, discard malformed entries, never follow URLs. */
export function readCharter(value: unknown): Charter | null {
  const raw = object(value)
  if (raw.version !== 1) return null
  const seen = new Set<string>()
  const people = (Array.isArray(raw.people) ? raw.people.slice(0, 8) : []).flatMap((value): Person[] => {
    const p = object(value)
    const wallet = text(p.wallet, 100)
    if (!isAddress(wallet, { strict: false }) || !CAPACITIES.includes(p.capacity as Person['capacity']) || seen.has(wallet.toLowerCase())) return []
    seen.add(wallet.toLowerCase())
    const name = text(p.name, 80)
    return [{ ...(name ? { name } : {}), wallet, capacity: p.capacity as Person['capacity'] }]
  })
  const contact = text(raw.contact, 254)
  return {
    version: 1,
    intent: text(raw.intent, 500),
    people,
    swarm: (Array.isArray(raw.swarm) ? raw.swarm.slice(0, 12) : []).filter((id): id is string => typeof id === 'string' && /^\d{1,78}$/.test(id)),
    contact: isPublicEmail(contact) ? contact : '',
    limits: charterLimits(raw.limits),
  }
}
