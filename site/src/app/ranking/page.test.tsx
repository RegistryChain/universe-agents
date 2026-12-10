import { renderToStaticMarkup as render } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { GRADE_WEIGHTS, PART_WEIGHTS, SCORE_DATE, SCORE_VERSION } from '@/lib/find/rank'
import RankingPage from './page'
it('prints the score constants, version, limits and independence rule', () => {
  const html = render(<RankingPage />)
  for (const [name, weight] of Object.entries(PART_WEIGHTS)) expect(html).toContain(`${name}: ${weight * 100}%`)
  for (const [name, weight] of Object.entries(GRADE_WEIGHTS)) expect(html).toContain(`${name}: ${weight}`)
  expect(html).toContain(`Score version ${SCORE_VERSION}`)
  expect(html).toContain(SCORE_DATE)
  expect(html).toContain('No payment, plan or sponsorship changes a score.')
  expect(html).toContain('IDF-weighted share of distinct task words')
  expect(html).toContain('Paid services order')
})
it('rank cannot import pricing or billing and its weights add to one', () => {
  const source = readFileSync(new URL('../../lib/find/rank.ts', import.meta.url), 'utf8')
  expect(source).not.toMatch(/(?:from\s*|import\s*\(|require\s*\()["'][^"']*(?:pricing|billing)/)
  expect(source).not.toContain('caller')
  expect(Object.values(PART_WEIGHTS).reduce((sum, n) => sum + n, 0)).toBeCloseTo(1)
})
