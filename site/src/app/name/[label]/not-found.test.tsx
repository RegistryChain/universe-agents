import { renderToStaticMarkup } from 'react-dom/server'
import { usePathname } from 'next/navigation'
import { describe, expect, it, vi } from 'vitest'

import NamePageNotFound from './not-found'

vi.mock('next/navigation', () => ({ usePathname: vi.fn() }))

describe('unregistered Agent ID name', () => {
  it.each(['/name/quiet', '/name/QUIET.ai', '/name/%71uiet'])('shows the public label and next steps for %s', (path) => {
    vi.mocked(usePathname).mockReturnValue(path)
    const html = renderToStaticMarkup(<NamePageNotFound />)
    expect(html).toContain('quiet.ai is not a registered Agent ID name.')
    expect(html).toContain('Agent ID names are issued in the Binance App. Once a name is registered, its holder can claim its page here.')
    expect(html).toContain('href="/names"')
    expect(html).toContain('href="/"')
    expect(html).not.toContain('0x')
  })

  it.each(['/name/bad-name', '/name/%3Cscript%3E', '/name/%ZZ', '/name/quiet/extra'])('keeps the generic page for %s', (path) => {
    vi.mocked(usePathname).mockReturnValue(path)
    const html = renderToStaticMarkup(<NamePageNotFound />)
    expect(html).toContain('Nothing registered here.')
    expect(html).toContain('href="/marketplace"')
    expect(html).not.toContain('is not a registered Agent ID name.')
  })
})
