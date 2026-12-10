import type { CallAnswer, Liveness, Price } from '@/lib/find/types'

export type FindState = { task: string; protocol: '' | 'mcp' | 'a2a'; live: boolean; free: boolean; kyc: boolean; corp: boolean; registry: boolean }
export function parseFindState(raw: Record<string, string | undefined>): FindState {
  return { task: raw.task?.trim() ?? '', protocol: raw.protocol === 'mcp' || raw.protocol === 'a2a' ? raw.protocol : '', live: raw.live === '1', free: raw.free === '1', kyc: raw.kyc === '1', corp: raw.corp === '1', registry: raw.sources !== 'bsc' }
}
export function serializeFindState(state: FindState) {
  const params = new URLSearchParams()
  if (state.task) params.set('task', state.task)
  if (state.protocol) params.set('protocol', state.protocol)
  for (const key of ['live', 'free', 'kyc', 'corp'] as const) if (state[key]) params.set(key, '1')
  if (!state.registry) params.set('sources', 'bsc')
  return params.toString()
}
export function checkedAgo(at?: string, now = Date.now()) {
  if (!at || !Number.isFinite(Date.parse(at))) return ''
  const minutes = Math.max(0, Math.floor((now - Date.parse(at)) / 60000))
  return minutes === 0 ? 'checked just now' : `checked ${minutes.toLocaleString('en-US')} min ago`
}
export function livenessLabel(live: Liveness) {
  return live.status === 'live' ? `Live${live.latencyMs === undefined ? '' : ` · ${live.latencyMs.toLocaleString('en-US')} ms`}` : ({ down: 'Did not answer', 'needs-key': 'Needs a key', 'asks-payment': 'Asks for payment', unchecked: 'Not checked' })[live.status]
}
export function historyLabel(live: Liveness) {
  return live.checks !== undefined && live.checks >= 5 && live.answered !== undefined ? `answered ${live.answered.toLocaleString('en-US')} of the last ${live.checks.toLocaleString('en-US')} checks` : ''
}
export function priceLabel(price: Price) {
  return price.kind === 'free' ? 'Answered a call without payment' : price.kind === 'x402' ? price.amount ? `Asks ${price.amount}${price.asset ? ` ${price.asset}` : ''} per call (x402)` : 'Says it charges per call (x402)' : 'Price not published'
}
export const gradeLabel = (grade: string) => grade.charAt(0).toUpperCase() + grade.slice(1)
export const plainObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
export type FormField = { name: string; type: string; required: boolean; description?: string; options?: unknown[] }
export function schemaFields(schema: unknown): FormField[] | null {
  if (!plainObject(schema) || !plainObject(schema.properties)) return null
  const required = Array.isArray(schema.required) ? schema.required : []
  const fields: FormField[] = []
  for (const [name, property] of Object.entries(schema.properties)) {
    if (!plainObject(property)) return null
    const type = property.type ?? (Array.isArray(property.enum) ? typeof property.enum[0] : undefined)
    if (!['string', 'number', 'integer', 'boolean'].includes(String(type))) return null
    if (Array.isArray(property.enum) && property.enum.some(v => v !== null && typeof v === 'object')) return null
    fields.push({ name, type: String(type), required: required.includes(name), description: typeof property.description === 'string' ? property.description : undefined, options: Array.isArray(property.enum) ? property.enum : undefined })
  }
  return fields
}
export function validateArguments(value: unknown, schema: unknown): Record<string, string> {
  if (!plainObject(value)) return { _json: 'Arguments must be a JSON object.' }
  if (!plainObject(schema)) return {}
  const errors: Record<string, string> = Object.create(null)
  const properties = plainObject(schema.properties) ? schema.properties : {}
  const required = Array.isArray(schema.required) ? schema.required : []
  for (const key of required) if (typeof key === 'string' && (!Object.hasOwn(value, key) || value[key] === undefined || value[key] === null || (typeof value[key] === 'string' && !value[key].trim()))) errors[key] = 'This field is required.'
  for (const [name, val] of Object.entries(value)) {
    const rule = properties[name]
    if (!plainObject(rule)) continue
    if (Array.isArray(rule.enum) && !rule.enum.some(option => JSON.stringify(option) === JSON.stringify(val))) errors[name] = 'Choose a listed value.'
    if (rule.type === 'integer' && (typeof val !== 'number' || !Number.isInteger(val))) errors[name] = 'Enter a whole number.'
    else if (rule.type === 'number' && (typeof val !== 'number' || !Number.isFinite(val))) errors[name] = 'Enter a number.'
    else if (['string', 'boolean'].includes(String(rule.type)) && typeof val !== rule.type) errors[name] = `Enter a ${rule.type} value.`
    else if (rule.type === 'object' && !plainObject(val)) errors[name] = 'Enter an object.'
    else if (rule.type === 'array' && !Array.isArray(val)) errors[name] = 'Enter an array.'
  }
  return errors
}
export function formArguments(fields: FormField[], values: Record<string, string | boolean>) {
  const args: Record<string, unknown> = Object.create(null)
  for (const field of fields) {
    const value = Object.hasOwn(values, field.name) ? values[field.name] : undefined
    if (value === undefined || value === '') { if (field.type === 'boolean') args[field.name] = false; continue }
    args[field.name] = field.options ? JSON.parse(String(value)) : field.type === 'number' || field.type === 'integer' ? Number(value) : value
  }
  return args
}
export function answerText(answer: CallAnswer) {
  const blocks = (answer.untrusted_result?.content ?? []).flatMap(item => typeof item.text === 'string' ? [item.text] : [])
  if (answer.untrusted_result?.structuredContent !== undefined) blocks.push(JSON.stringify(answer.untrusted_result.structuredContent, null, 2))
  let remaining = 20000
  let cut = answer.truncated
  const texts = blocks.flatMap(block => {
    if (block.length > remaining) cut = true
    const text = block.slice(0, remaining)
    remaining -= text.length
    return text ? [text] : []
  })
  return { texts, cut }
}
