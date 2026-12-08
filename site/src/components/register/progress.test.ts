import { expect, it } from 'vitest'
import { parseSent } from './progress'

it('restores a sent transaction and ignores broken or unsafe browser state', () => {
  const sent = { hash: `0x${'a'.repeat(64)}`, owner: `0x${'b'.repeat(40)}`, name: 'My agent' }
  expect(parseSent(JSON.stringify(sent))).toEqual(sent)
  for (const value of [null, '{', 'null', '{}', JSON.stringify({ ...sent, agentId: '../names' }), JSON.stringify({ ...sent, hash: 'bad' })])
    expect(parseSent(value)).toBeNull()
})
