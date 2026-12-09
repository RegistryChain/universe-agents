export type InboxMessage = { from: string; message: string }
export type StoredInboxMessage = InboxMessage & { at: string }

// Check before trimming: trim must not hide a control character at either end.
const hidden = /[\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/u
const controls = /[\p{Cc}\p{Zl}\p{Zp}]/u

/** Only plain data objects are accepted; returned errors are safe to show as text. */
export function parseMessage(body: unknown): InboxMessage | { error: string } {
  try {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Send a message as a JSON object.' }
    const prototype = Object.getPrototypeOf(body)
    if (prototype !== Object.prototype && prototype !== null) return { error: 'Send a message as a JSON object.' }
    const fields = Object.getOwnPropertyDescriptors(body)
    for (const key of Reflect.ownKeys(fields)) {
      if (typeof key !== 'string' || !['message', 'from', 'website'].includes(key)) return { error: 'Use only the message, from and website fields.' }
      if (!('value' in fields[key])) return { error: 'Send plain text fields.' }
    }
    const message: unknown = fields.message?.value
    const from: unknown = fields.from?.value ?? ''
    if (fields.website && fields.website.value !== '') return { error: 'Leave the website field empty.' }
    if (typeof message !== 'string') return { error: 'Write a message.' }
    if (fields.from && typeof fields.from.value !== 'string') return { error: 'From must be plain text.' }
    if (typeof from !== 'string') return { error: 'From must be plain text.' }
    if (hidden.test(message) || controls.test(message.replace(/[\r\n]/g, '')) || hidden.test(from) || controls.test(from)) {
      return { error: 'Remove hidden or control characters. Line breaks are allowed in the message.' }
    }
    const clean = { from: from.trim(), message: message.trim() }
    if (clean.message.length < 10 || clean.message.length > 2_000) return { error: 'Write a message between 10 and 2,000 characters.' }
    if (from.length > 120) return { error: 'Keep From to 120 characters or fewer.' }
    return clean
  } catch {
    return { error: 'Send plain text fields.' }
  }
}

export function agentIdOk(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 12 && !/[^0-9]/.test(id)
}

export function blobPath(agentId: string, at: string, random: string): string {
  if (!agentIdOk(agentId)) throw new Error('Use a valid agent number.')
  if (typeof at !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at) || !Number.isFinite(Date.parse(at)) || new Date(at).toISOString() !== at) {
    throw new Error('Use a valid message time.')
  }
  if (typeof random !== 'string' || random.length !== 8 || !/^[0-9a-f]{8}$/i.test(random)) throw new Error('Use eight random hex characters.')
  return `inbox/${BigInt(agentId)}/${at.replace(/[^0-9TZ]/g, '')}-${random.toLowerCase()}.json`
}

export function readChallenge(agentId: string, address: string, ts: number): string {
  if (!agentIdOk(agentId) || typeof address !== 'string' || address.length !== 42 || !/^0x[0-9a-fA-F]{40}$/.test(address) || !Number.isSafeInteger(ts) || ts < 0) {
    throw new Error('Use a valid agent, wallet and time.')
  }
  return `Open Agent inbox\nAgent #${agentId}\nWallet ${address.toLowerCase()}\nTime ${ts}`
}

/** Both times are Unix seconds. */
export function freshEnough(ts: number, now: number): boolean {
  return Number.isSafeInteger(ts) && ts >= 0 && Number.isSafeInteger(now) && now >= 0 && Math.abs(now - ts) <= 300
}

/** Upload times and now are milliseconds since the epoch (Date#getTime). */
export function overLimit(times: readonly number[], now: number): boolean {
  // shortcut: no per-sender limit because we keep no sender data, add one before use beyond the hackathon.
  if (!Array.isArray(times) || !Number.isFinite(now) || times.some((time) => !Number.isFinite(time))) return true
  return times.length >= 200 || times.filter((time) => time >= now - 600_000).length >= 10
}

export const EMAIL_DOMAIN = 'openagent.ing'

/** `341553@openagent.ing` → "341553". Only an agent number is an address, so nobody can take a name they do not hold. */
export function emailAgentId(address: unknown): string | null {
  const match = typeof address === 'string' ? /^([0-9]{1,12})@openagent\.ing$/i.exec(address.trim()) : null
  return match ? BigInt(match[1]).toString() : null
}

/**
 * An email as an inbox message: subject and plain text only, cut to the inbox limit. The From line of an email can be
 * forged, so it is marked unless the sender's own domain vouches for it (DMARC pass).
 */
export function emailToMessage(email: { from?: unknown; subject?: unknown; text?: unknown; dmarc?: unknown }): InboxMessage | { error: string } {
  const plain = (value: unknown) => (typeof value === 'string' ? value : '').replace(/\r\n?/g, '\n').replace(/[\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/gu, '').replace(/[^\P{C}\n]|[\p{Zl}\p{Zp}]/gu, ' ')
  const subject = plain(email.subject).replace(/\n/g, ' ').trim().slice(0, 200) || '(no subject)'
  const text = plain(email.text).trim() || '(This email has no plain text part. HTML and attachments are not kept.)'
  const sender = plain(email.from).replace(/\n/g, ' ').trim().slice(0, 80) || 'unknown sender'
  return parseMessage({
    from: `${sender} · by email${email.dmarc === 'pass' ? '' : ', sender not verified'}`,
    message: `Subject: ${subject}\n\n${text}`.slice(0, 2_000).replace(/[\uD800-\uDBFF]$/, '').trim(),
  })
}
