import { describe, expect, it } from 'vitest'

import { type Candidate, pickFeatured, platformOf, profileScore } from './featured'

const file = (metadata: Record<string, unknown>) => ({ erc8004__snapshot: { metadata } })

describe('profileScore', () => {
  it('needs a picture and a name someone chose', () => {
    expect(profileScore({ name: 'Luna', ...file({}) })).toBe(0)
    expect(profileScore({ name: 'ERC-8004 Agent 422728', ...file({ image: 'https://x.example/a.png' }) })).toBe(0)
    expect(profileScore({ name: 'Test92148', ...file({ image: 'https://x.example/a.png' }) })).toBe(0)
    expect(profileScore({ name: 'Luna', ...file({ image: 'https://x.example/a.png' }) })).toBe(3)
  })

  it('adds for a description, services, stated mechanisms and ratings', () => {
    const full = {
      name: 'Luna',
      description: 'Trades prediction markets for its owner and reports every position.',
      erc8004__reputation: { trust: { ranked: true } },
      ...file({ image: 'ipfs://cid', services: [{ endpoint: 'https://a.example' }, { endpoint: 'https://b.example' }, {}], supportedTrust: ['reputation'], x402Support: true }),
    }
    expect(profileScore(full)).toBe(3 + 2 + 2 + 1 + 1 + 5)
    expect(profileScore({ ...full, description: 'Short', erc8004__reputation: {} })).toBe(3 + 1 + 2 + 1 + 1)
  })
})

describe('platformOf', () => {
  it('is the site of the first service, else the owner', () => {
    expect(platformOf(file({ services: [{ endpoint: 'https://api.termix.live/agents/7' }] }))).toBe('termix.live')
    expect(platformOf({ owner: '0xABC', ...file({ services: [{ endpoint: 'not a link' }] }) })).toBe('owner:0xabc')
  })
})

describe('pickFeatured', () => {
  const c = (id: string, score: number, over: Partial<Candidate> = {}): Candidate => ({ id, image: `img-${id}`, owner: `owner-${id}`, platform: `platform-${id}`, score, ...over })

  it('puts the best profile first and leaves out the ones without a score', () => {
    expect(pickFeatured([c('a', 4), c('b', 0), c('c', 9), c('d', 4)], 10)).toEqual(['c', 'a', 'd'])
    expect(pickFeatured([c('a', 4), c('c', 9)], 1)).toEqual(['c'])
  })

  it('keeps one agent per picture and two per owner', () => {
    const same = { image: 'one', owner: 'o' }
    expect(pickFeatured([c('a', 5, same), c('b', 5, same), c('c', 5, { owner: 'o' }), c('d', 5, { owner: 'o' })], 10)).toEqual(['a', 'c'])
  })

  it('mixes platforms: a platform with many equal agents does not fill the top', () => {
    const many = ['t1', 't2', 't3', 't4'].map((id) => c(id, 7, { platform: 'termix.live' }))
    expect(pickFeatured([...many, c('x', 6.5), c('y', 6)], 10)).toEqual(['t1', 't2', 'x', 't3', 'y', 't4'])
  })
})
