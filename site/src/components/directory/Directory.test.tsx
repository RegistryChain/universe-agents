import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import type { DirectoryPage } from '@/app/actions'
import { parseDirectoryQuery } from '@/lib/directory/query'
import { mapDirectoryRow } from '@/lib/directory/rows'

import { parseFindState } from '@/components/find/helpers'

import { Directory } from './Directory'

vi.mock('next/navigation', () => ({
  usePathname: () => '/marketplace',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}))

describe('marketplace directory', () => {
  const empty: DirectoryPage = { status: 'ok', rows: [], totalCount: 0, names: {}, kyc: [] }
  it('renders a task search without the full directory and links to name search', () => {
    const html = renderToStaticMarkup(<Directory data={empty} query={parseDirectoryQuery({})} variant="marketplace" findState={parseFindState({ task: 'BNB price' })} />)
    expect(html).toContain('value="BNB price"')
    expect(html).toContain('/marketplace?view=all&amp;q=BNB%20price')
    expect(html).not.toContain('id="all"')
    expect(html).not.toContain('<table')
    expect(html).toContain('role="status"')
  })
  it('keeps legacy name searches in all-agents mode and shows the query in the search bar', () => {
    const html = renderToStaticMarkup(<Directory data={empty} query={parseDirectoryQuery({ q: 'Research' })} variant="marketplace" />)
    expect(html.match(/<input\b[^>]*>/)?.[0]).toContain('value="Research"')
    expect(html).toContain('Clear search')
    expect(html).toContain('id="all"')
    expect(html).not.toContain('Callable resources')
  })
  it('separates callable search from the full directory while preserving the home hero', () => {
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

    expect(html).toContain('<h1>Find an agent for the job.</h1>')
    const form = html.match(/<form\b[^>]*>/)?.[0]
    expect(form).toContain('action="/marketplace"')
    expect(form).toContain('method="get"')
    const input = html.match(/<input\b[^>]*>/)?.[0]
    expect(input).toContain('aria-label="Search the marketplace"')
    expect(input).toContain('name="task"')
    expect(input).toContain('type="search"')
    expect(html).toContain('What do you need done? Try “current BNB price”')
    expect(html).toContain('aria-label="Callable resources"')
    expect(html).not.toContain('<table')
    const directory = renderToStaticMarkup(<Directory data={data} query={query} variant="marketplace" browseMode="all" />)
    expect(directory).toContain('href="/agent/1"')
    expect(directory).toContain('href="/agent/2"')
    expect(directory).toContain('<b>2</b> agents')
    expect(directory).toContain('name="view" value="all"')
    expect(directory).not.toContain('aria-label="Callable resources"')
    expect(directory).not.toContain('aria-label="Resource filters"')
    expect(html).not.toContain('Build Your Agent Corp')
    expect(html).not.toContain('corporation-diagram')
    expect(html).not.toContain('Open Agent activity')
    expect(html).not.toContain('02 / OPEN FOR BUSINESS')

    const home = renderToStaticMarkup(<Directory data={data} query={query} />)
    expect(home).toContain('Build Your Agent Corp')
    expect(home).toContain('corporation-diagram')
    expect(home).not.toContain('Resource filters')
    expect(home).not.toContain('Callable resources')
  })
})
