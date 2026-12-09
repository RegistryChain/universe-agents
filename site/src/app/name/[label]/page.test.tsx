import { renderToStaticMarkup } from 'react-dom/server'
import { zeroAddress } from 'viem'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fakeDeps } from '@/lib/bsc/fake'
import { profile } from '@/lib/bsc/profile'
import { read } from '../../read'
import NamePage, { generateMetadata } from './page'

vi.mock('../../read', () => ({ read: vi.fn() }))
vi.mock('@/wallet', () => ({ useWallet: () => ({ address: null, provider: null, connect: vi.fn() }), short: (value: string) => value }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), notFound: () => { throw new Error('not found') } }))

const HOLDER = '0x3333333333333333333333333333333333333333'
const params = Promise.resolve({ label: 'quiet' })

beforeEach(() => vi.clearAllMocks())

describe('unclaimed name profile', () => {
  it('uses the not-found boundary for unregistered names', async () => {
    vi.mocked(read).mockResolvedValue({ ok: false, status: 404, message: 'quiet.ai is not an Agent ID name' })
    await expect(NamePage({ params })).rejects.toThrow('not found')
  })

  it('rejects invalid handle characters before reading the chain', async () => {
    await expect(NamePage({ params: Promise.resolve({ label: 'bad-name' }) })).rejects.toThrow('not found')
    expect(read).not.toHaveBeenCalled()
  })

  it('renders the full empty profile and claim instructions without disclosing the holder anywhere', async () => {
    const deps = fakeDeps({ reads: {
      resolve: () => [zeroAddress, false, 0n, false],
      ownerOfHandle: () => HOLDER,
    } })
    // Exercise the actual privacy boundary before giving its result to the page.
    const p = await profile('quiet', deps)
    vi.mocked(read).mockResolvedValue({ ok: true, data: { p, contract: deps.contract } })
    const html = renderToStaticMarkup(await NamePage({ params }))
    const metadata = await generateMetadata({ params })

    expect(html).toContain('<h1>quiet.ai</h1>')
    expect(html).toContain('Agent ID registered')
    expect(html).toContain('Page not claimed yet')
    for (const heading of ['Agent Corporation', 'Records', 'Trust check', 'Payments']) {
      expect(html).toContain(`>${heading}</h2>`)
    }
    expect(html).toContain('Connect wallet to claim')
    expect(html).toContain('baw wallet send')
    expect(html).toContain('baw contract-call preview')
    expect(html).not.toContain('href="/pay/')
    // Covers text, links, attributes, JSON and metadata; protocol contract addresses remain permitted.
    expect(JSON.stringify({ html, metadata, p }).toLowerCase()).not.toContain(HOLDER.toLowerCase())
    expect(p).toEqual({ handle: 'quiet', registered: true, claimed: false })
    expect(metadata.title).toBe('quiet.ai')
  })
})
