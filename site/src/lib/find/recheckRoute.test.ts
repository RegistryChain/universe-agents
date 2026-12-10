import { afterEach, expect, it, vi } from 'vitest'
vi.mock('./recheck', () => ({ recheck: vi.fn(async () => ({ declared: 12, valid: 10, checked: 8, answered: 3, probed: 8 })) }))
import { GET, POST, maxDuration } from '@/app/api/find/recheck/route'
import { recheck } from './recheck'
import config from '../../../vercel.json'
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })
const request = (authorization?: string) => new Request('https://openagent.ing/api/find/recheck', { headers: authorization ? { authorization } : {} })
it('requires configured exact Bearer auth for GET and POST', async () => {
  vi.stubEnv('CRON_SECRET', '')
  expect((await GET(request('Bearer secret'))).status).toBe(401)
  vi.stubEnv('CRON_SECRET', 'secret')
  for (const route of [GET, POST]) for (const auth of [undefined, 'secret', 'Bearer wrong', 'bearer secret']) expect((await route(request(auth))).status).toBe(401)
  expect(recheck).not.toHaveBeenCalled()
  for (const route of [GET, POST]) {
    const response = await route(request('Bearer secret'))
    expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toMatchObject({ declared: 12, valid: 10, checked: 8, answered: 3 })
  }
  expect(recheck).toHaveBeenCalledTimes(2); expect(maxDuration).toBe(300)
})
it('keeps reindex and schedules recheck every six hours at a separate minute', () => {
  expect(config.crons).toContainEqual({ path: '/api/x402/reindex', schedule: '17 */6 * * *' })
  expect(config.crons).toContainEqual({ path: '/api/find/recheck', schedule: '43 */6 * * *' })
})
