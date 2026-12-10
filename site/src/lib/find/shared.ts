export const object = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}
export const text = (v: unknown, max = 2000): string => typeof v === 'string' ? v.trim().slice(0, max) : ''
export class FindError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 429 | 503 = 503, readonly usage?: import('./types').Usage) { super(message) }
}
export function resourceId(v: unknown): string {
  if (typeof v !== 'string' || v.length > 250) throw new FindError('Use a listed resource id.', 400)
  if (/^bsc:\d{1,15}$/.test(v)) return `bsc:${BigInt(v.slice(4))}`
  if (/^mcp:[a-zA-Z0-9][a-zA-Z0-9._-]*\/[a-zA-Z0-9._/-]+$/.test(v) && !v.includes('..')) return v
  throw new FindError('Use a listed resource id.', 400)
}
