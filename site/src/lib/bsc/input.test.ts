import { describe, expect, it } from 'vitest'

import { fakeDeps } from './fake'
import { nameOf, parseHandle, Refusal, respond } from './input'

describe('parseHandle', () => {
  it.each([
    ['alice', 'alice'],
    [' Alice.AI ', 'alice'],
    ['ALICE', 'alice'],
    ['agent007.ai', 'agent007'],
    ['a', 'a'],
    ['x'.repeat(32), 'x'.repeat(32)],
  ])('%j → %s', (input, handle) => {
    expect(parseHandle(input)).toBe(handle)
    expect(nameOf(parseHandle(input))).toBe(`${handle}.ai`)
  })

  it.each(['', '.ai', 'luna-trader', 'luna.universe.eth', 'x'.repeat(33), 'ali ce', 'alice.ai.ai', 'аlice', '0x70997970C51812dc3A010C7d01b50e0d17dc79C8', null, undefined])(
    'refuses %j',
    (input) => {
      expect(() => parseHandle(input)).toThrow(Refusal)
    },
  )
})

describe('respond', () => {
  it('503 before deploy, a Refusal as its status, other errors as 502', async () => {
    const pending = await respond(async () => ({}), null)
    expect([pending.status, await pending.json()]).toEqual([503, { message: 'contract not deployed yet' }])
    const refused = await respond(async () => parseHandle('no-dash'), fakeDeps())
    expect(refused.status).toBe(400)
    const quiet = console.error
    console.error = () => {}
    const broken = await respond(async () => Promise.reject(new Error('x')), fakeDeps())
    console.error = quiet
    expect(broken.status).toBe(502)
  })
})
