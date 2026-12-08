import { describe, expect, it } from 'vitest'
import { agentNumber, httpsUrl, preferredHolder } from './presentation'

describe('untrusted agent presentation', () => {
  it('rejects malformed URLs, dangerous schemes and invalid uint256 ids', () => {
    for (const uri of ['https://', 'https://a b', 'javascript:alert(1)', 'https://user:password@example.com'])
      expect(httpsUrl(uri)).toBeNull()
    expect(httpsUrl('https://example.com/file.json')?.hostname).toBe('example.com')
    for (const id of ['', 'oops', '-1', '1.5', (2n ** 256n).toString()]) expect(agentNumber(id)).toBeNull()
    expect(agentNumber('422726')).toBe(422726n)
  })
  it('prefers a claimed agent wallet over an unclaimed owner without attributing its name to the owner', () => {
    expect(preferredHolder({ owner: { handle: null }, wallet: { handle: 'claimed' } }, 'OWNER', 'WALLET')).toEqual({
      holder: { handle: 'claimed' },
      source: 'agent wallet',
    })
    expect(preferredHolder({ wallet: { handle: null } }, 'owner', 'wallet').source).toBe('agent wallet')
  })
})
