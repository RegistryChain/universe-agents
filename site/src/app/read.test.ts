import { zeroAddress } from 'viem'
import { describe, expect, it, vi } from 'vitest'

import { check } from '@/lib/bsc/check'
import { fakeDeps } from '@/lib/bsc/fake'
import { Refusal } from '@/lib/bsc/input'

import { NOT_DEPLOYED, read } from './read'

describe('read (server pages)', () => {
  it('says not deployed yet without a contract', async () => {
    expect(await read(async () => 1, null)).toEqual({ ok: false, status: 503, message: NOT_DEPLOYED })
  })

  it('passes refusals through and hides other errors behind the chain message', async () => {
    expect(await read(async () => Promise.reject(new Refusal('nope', 404)), fakeDeps())).toEqual({ ok: false, status: 404, message: 'nope' })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const out = await read(async () => Promise.reject(new Error('socket hang up')), fakeDeps())
    expect(out).toMatchObject({ ok: false, status: 502 })
  })

  it('returns the data', async () => {
    const deps = fakeDeps({ reads: { ownerOfHandle: () => zeroAddress, resolve: () => [zeroAddress, false, 0n, false] } })
    const out = await read((d) => check({ name: 'nobody.ai' }, d), deps)
    expect(out).toMatchObject({ ok: true, data: { verdict: 'unknown', address: null } })
  })
})
