import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import type { DirectoryPage } from '@/app/actions'
import { parseDirectoryQuery } from '@/lib/directory/query'
import { mapDirectoryRow } from '@/lib/directory/rows'

import { Directory } from './Directory'

vi.mock('next/navigation', () => ({
  usePathname: () => '/marketplace',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}))

describe('marketplace directory', () => {
  it('renders a dedicated search and directory while preserving the default home hero', () => {
    const data: DirectoryPage = {
      status: 'ok',
      rows: [
        mapDirectoryRow({ erc8004__agentId: 1, name: 'Research Agent' }),
        mapDirectoryRow({ erc8004__agentId: 2, name: 'Planning Agent' }),
      ],
      totalCount: 2,
      names: {},
      kyc: [],
    }
    const query = parseDirectoryQuery({})
    const html = renderToStaticMarkup(<Directory data={data} query={query} variant="marketplace" />)

    expect(html).toContain('<h1>The marketplace</h1>')
    const form = html.match(/<form\b[^>]*>/)?.[0]
    expect(form).toContain('action="/marketplace"')
    expect(form).toContain('method="get"')
    const input = html.match(/<input\b[^>]*>/)?.[0]
    expect(input).toContain('aria-label="Search the marketplace"')
    expect(input).toContain('name="q"')
    expect(input).toContain('type="search"')
    expect(html).toContain('Search by name, keyword or description')
    expect(html).toContain('href="/agent/1"')
    expect(html).toContain('href="/agent/2"')
    expect(html).toContain('<b>2</b> corporations')
    expect(html).not.toContain('Build Your Agent Corp')
    expect(html).not.toContain('corporation-diagram')
    expect(html).not.toContain('Open Agent activity')
    expect(html).not.toContain('02 / OPEN FOR BUSINESS')

    const home = renderToStaticMarkup(<Directory data={data} query={query} />)
    expect(home).toContain('Build Your Agent Corp')
    expect(home).toContain('corporation-diagram')
  })
})
