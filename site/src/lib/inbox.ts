import { keccak256, toBytes } from 'viem'

export type Otp = { code: string; confidence: number }
export type InboxMessage = {
  dir: 'in' | 'out'
  from: { address: string; name: string }
  to: string
  subject: string
  text: string
  html?: string
  links: string[]
  otp: Otp | null
  msgId: string
  dmarc: string
}
export type StoredInboxMessage = InboxMessage & { v: 2; at: string }
export type MailMessage = Omit<StoredInboxMessage, 'v' | 'msgId'> & { key: string; hasHtml?: boolean }
export const EMAIL_DOMAIN = 'openagent.ing'
export const MAX_HTML = 500_000
// JSON escaping can expand one HTML character to six bytes.
export const STORED_LIMIT = 3_300_000

export function cleanText(value: unknown, limit: number, multiline = false): string {
  return (typeof value === 'string' ? value.slice(0, 1_000_000) : '')
    .replace(/\r\n?/g, '\n').replace(/[\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/gu, '')
    .replace(/[^\P{C}\n]|[\p{Zl}\p{Zp}]/gu, ' ').replace(multiline ? /\t/g : /\n/g, ' ')
    .trim().slice(0, limit).replace(/[\uD800-\uDBFF]$/, '')
}

// Ported from AgentFlare (ISC), github.com/LeoFranklin015/AgentFlare
export const strip = (html: string) => html.slice(0, 500_000).replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim()

// Ported from AgentFlare (ISC), github.com/LeoFranklin015/AgentFlare
export const stripQuoted = (text: string) => text.split(/\n[^\n]{0,200}\bwrote:\s*\n|\n-{2,}\s*(?:Original Message|Forwarded message)/i)[0].split('\n').filter((line) => !line.trimStart().startsWith('>')).join('\n')

// Ported from AgentFlare (ISC), github.com/LeoFranklin015/AgentFlare
export function extractOtp(subject: string, text: string): Otp | null {
  const hint = /(code|otp|verification|verify|passcode|one[- ]time|pin|confirm)/i
  const hay = `${/^\s*(re|fwd?):/i.test(subject) ? '' : subject}\n${stripQuoted(text)}`.slice(0, 20_000)
  const candidates: Otp[] = []
  for (const match of hay.matchAll(/\b([0-9]{4,8}|(?=[A-Z0-9]*[0-9])(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6,8})\b/g)) {
    const code = match[1], i = match.index ?? 0
    if (/[-\/#]/.test(hay[i - 1] ?? '') || /[-\/]/.test(hay[i + code.length] ?? '')) continue
    const near = hay.slice(Math.max(0, i - 80), i + code.length + 40)
    if (/^(19|20)\d{2}$/.test(code) && !hint.test(near)) continue
    let confidence = hint.test(near) ? 0.9 : 0.4
    if (/^\d{6}$/.test(code)) confidence += 0.05
    if (i < subject.length + 1) confidence += 0.03
    candidates.push({ code, confidence: Math.min(0.99, confidence) })
  }
  return candidates.sort((a, b) => b.confidence - a.confidence)[0] ?? null
}

export function mailAddress(value: unknown): string {
  // Never repair a malformed sender into a different, replyable address.
  if (typeof value !== 'string' || value.length > 254 || cleanText(value, 254) !== value) return ''
  return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?\.[a-zA-Z]{2,63}$/.test(value) ? value : ''
}

export function cleanLinks(values: unknown): string[] {
  if (!Array.isArray(values)) return []
  const links: string[] = []
  for (const value of values.slice(0, 100)) {
    if (typeof value !== 'string' || value.length > 500) continue
    const link = cleanText(value, 500)
    try {
      if (!/^https?:\/\//i.test(link) || !['http:', 'https:'].includes(new URL(link).protocol)) continue
      if (!links.includes(link)) links.push(link)
    } catch { /* Ignore malformed links. */ }
    if (links.length === 50) break
  }
  return links
}

function dmarcStatus(value: unknown): string {
  // Cleaning must never turn an unverified status into an authorization to send.
  if (value === 'pass') return 'pass'
  const clean = cleanText(value, 40).toLowerCase()
  return clean === 'pass' ? 'unknown' : clean
}

export function emailToMessage(email: { from?: unknown; to?: unknown; subject?: unknown; text?: unknown; html?: unknown; dmarc?: unknown; message_id?: unknown }): InboxMessage {
  const raw = typeof email.from === 'string' ? email.from.slice(0, 1_000) : ''
  const match = /^(.*?)\s*<([^<>]+)>\s*$/.exec(raw)
  const from = { address: mailAddress((match?.[2] ?? raw).trim()), name: cleanText(match?.[1]?.replace(/^"|"$/g, '') ?? '', 120) }
  const html = typeof email.html === 'string' ? email.html.slice(0, 500_000) : ''
  const text = cleanText(typeof email.text === 'string' && email.text.trim() ? email.text : strip(html), 20_000, true)
  const subject = cleanText(email.subject, 300) || '(no subject)'
  const links = cleanLinks((`${html} ${text}`.match(/https?:\/\/[^\s"'<>)]+/gi) ?? []).slice(0, 100))
  return { ...(typeof email.html === 'string' && email.html.length <= MAX_HTML && email.html ? { html: email.html } : {}), dir: 'in', from, to: mailAddress(email.to), subject, text, links, otp: extractOtp(subject, text), msgId: cleanText(email.message_id, 500), dmarc: dmarcStatus(email.dmarc) }
}

export function parseStored(value: unknown): StoredInboxMessage | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const m = value as Record<string, unknown>
  if (m.v !== 2 || !validTime(m.at) || !['in', 'out'].includes(String(m.dir)) || !m.from || typeof m.from !== 'object' || Array.isArray(m.from)) return null
  const from = m.from as Record<string, unknown>
  if (typeof m.text !== 'string' || typeof m.subject !== 'string' || typeof from.address !== 'string' || typeof from.name !== 'string' || typeof m.to !== 'string' || !Array.isArray(m.links)) return null
  const o = m.otp as Partial<Otp> | null
  const otp = o && typeof o.code === 'string' && /^[A-Z0-9]{4,8}$/.test(o.code) && typeof o.confidence === 'number' && Number.isFinite(o.confidence) && o.confidence >= 0 && o.confidence <= 1 ? { code: o.code, confidence: o.confidence } : null
  return { ...(typeof m.html === 'string' && m.html.length <= MAX_HTML && m.html ? { html: m.html } : {}), v: 2, at: m.at, dir: m.dir as 'in' | 'out', from: { address: mailAddress(from.address), name: cleanText(from.name, 120) }, to: mailAddress(m.to), subject: cleanText(m.subject, 300), text: cleanText(m.text, 20_000, true), links: cleanLinks(m.links), otp, msgId: cleanText(m.msgId, 500), dmarc: dmarcStatus(m.dmarc) }
}

export function agentIdOk(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 12 && !/[^0-9]/.test(id)
}
function validTime(at: unknown): at is string {
  return typeof at === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at) && Number.isFinite(Date.parse(at)) && new Date(at).toISOString() === at
}
export function blobPath(agentId: string, at: string, random: string, dir: 'in' | 'out' | 'new' = 'in'): string {
  if (!agentIdOk(agentId) || !validTime(at) || typeof random !== 'string' || !/^[0-9a-f]{8}$/i.test(random) || random.length !== 8 || !['in', 'out', 'new'].includes(dir)) throw new Error('Use a valid message path.')
  return `inbox/${BigInt(agentId)}/${at.replace(/[^0-9TZ]/g, '')}-${random.toLowerCase()}${dir === 'new' ? '.new.out' : dir === 'out' ? '.out' : ''}.json`
}
export function messageKeyOk(key: unknown): key is string {
  if (typeof key !== 'string' || key.length > 44) return false
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z-([a-f0-9]{8})(\.new\.out|\.out)?\.json$/.exec(key)
  return !!match && match[0] === key && validTime(`${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}.${match[7]}Z`)
}
export function readChallenge(agentId: string, address: string, ts: number): string {
  if (!agentIdOk(agentId) || typeof address !== 'string' || address.length !== 42 || !/^0x[0-9a-fA-F]{40}$/.test(address) || !Number.isSafeInteger(ts) || ts < 0) throw new Error('Use a valid agent, wallet and time.')
  return `Open Agent inbox\nAgent #${agentId}\nWallet ${address.toLowerCase()}\nTime ${ts}`
}
export function replyChallenge(agentId: string, address: string, ts: number, key: string, text: string): string {
  readChallenge(agentId, address, ts)
  if (!messageKeyOk(key) || typeof text !== 'string' || text.length < 1 || text.length > 5_000) throw new Error('Use a valid message key and reply.')
  return `Open Agent mail\nAgent #${agentId}\nWallet ${address.toLowerCase()}\nTime ${ts}\nReply to ${key}\nBody ${keccak256(toBytes(text))}`
}
export function freshEnough(ts: number, now: number): boolean {
  return Number.isSafeInteger(ts) && ts >= 0 && Number.isSafeInteger(now) && now >= 0 && Math.abs(now - ts) <= 300
}
export function overLimit(times: readonly number[], now: number): boolean {
  if (!Array.isArray(times) || !Number.isFinite(now) || times.some((time) => !Number.isFinite(time))) return true
  return times.length >= 200 || times.filter((time) => time >= now - 600_000).length >= 10
}
export function emailAgentId(address: unknown): string | null {
  const match = typeof address === 'string' && address.length <= 254 ? /^([0-9]{1,12})@openagent\.ing$/i.exec(address.trim()) : null
  return match ? BigInt(match[1]).toString() : null
}

export function deleteChallenge(agentId: string, address: string, ts: number, key: string): string {
  readChallenge(agentId, address, ts)
  if (!messageKeyOk(key)) throw new Error('Use a valid message key.')
  return `Open Agent mail\nAgent #${agentId}\nWallet ${address.toLowerCase()}\nTime ${ts}\nDelete ${key}`
}
export function sendChallenge(agentId: string, address: string, ts: number, to: string, subject: string, text: string): string {
  readChallenge(agentId, address, ts)
  if (!mailAddress(to) || to.toLowerCase().endsWith('@openagent.ing') || typeof subject !== 'string' || subject.length < 1 || subject.length > 200 || !cleanText(subject, 200) || typeof text !== 'string' || text.length < 1 || text.length > 5_000 || !cleanText(text, 5_000, true)) throw new Error('Use one outside email address, a subject of 1 to 200 characters and text of 1 to 5,000 characters.')
  return `Open Agent mail\nAgent #${agentId}\nWallet ${address.toLowerCase()}\nTime ${ts}\nSend to ${to.toLowerCase()}\nSubject ${keccak256(toBytes(subject))}\nBody ${keccak256(toBytes(text))}`
}
