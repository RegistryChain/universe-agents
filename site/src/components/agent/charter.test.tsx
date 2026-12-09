import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readCharter } from './charter'
import { CorporationCharter } from './Corporation'

const wallet = '0x1111111111111111111111111111111111111111'
it('tolerates missing or malformed registration data', () => {
  for (const value of [null, [], '<script>', { version: 2 }]) expect(readCharter(value)).toBeNull()
  expect(readCharter({ version: 1, intent: {}, people: [null, {}, { wallet, capacity: 'boss' }], swarm: ['javascript:alert(1)', {}, '137'], contact: 'bad' })).toEqual({ version: 1, intent: '', people: [], swarm: ['137'], contact: '' })
})
describe('charter display', () => {
  it('renders untrusted content only as text and uses safe swarm paths', () => {
    const charter = readCharter({ version: 1, intent: '<script>alert(1)</script>', people: [{ name: '<img src=x>', wallet, capacity: 'owner' }, { wallet, capacity: 'operator' }], swarm: ['137'], contact: 'hello@example.com' })
    const html = renderToStaticMarkup(<CorporationCharter charter={charter} />)
    expect(charter?.people).toHaveLength(1)
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<script>')
    expect(html).toContain('href="/agent/137"')
    expect(html).toContain('mailto:hello@example.com')
  })
})
