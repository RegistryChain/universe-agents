import { cleanText, messageKeyOk, parseStored, type MailMessage } from '@/lib/inbox'

export function parseMail(value: unknown): MailMessage {
  if (!value || typeof value !== 'object' || !('key' in value) || !messageKeyOk(value.key)) throw new Error('The email could not be read.')
  const stored = parseStored({ ...value, v: 2 })
  if (!stored) throw new Error('The email could not be read.')
  const { v, msgId, ...message } = stored
  void v; void msgId
  return { ...message, key: value.key, hasHtml: 'hasHtml' in value && value.hasHtml === true }
}
export function errorText(body: unknown, fallback: string): string {
  return body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' ? cleanText(body.error, 300) : fallback
}
export function filterMail(messages: MailMessage[], query: string) {
  const term = query.trim().toLowerCase()
  return messages.filter((m) => `${m.from.name} ${m.from.address} ${m.to} ${m.subject} ${m.text}`.toLowerCase().includes(term))
}
// Ported from AgentFlare (ISC), github.com/LeoFranklin015/AgentFlare
export function mailDocument(html: string) {
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><base target="_blank"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><style>body{margin:16px;font:16px/1.5 sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}</style></head><body>${html}</body></html>`
}
