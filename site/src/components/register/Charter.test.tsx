import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { charterFile, emptyCharter } from '@/lib/register'
import { CharterEditor } from './CharterEditor'
import { CharterSummary } from './CharterSummary'

it('offers a labelled one-line spending declaration limited to 200 characters', () => {
  const html = renderToStaticMarkup(<CharterEditor charter={emptyCharter} onChange={() => {}} />)
  expect(html).toContain('Spending rules you declare (optional)')
  expect(html).toContain('<input maxLength="200" value=""')
  expect(html).toContain('Shown on your page as your own statement. Nobody can verify it: a Binance Agentic Wallet keeps its limits inside Binance.')
})

it('includes the saved declaration in review as escaped text and omits empty rules', () => {
  const html = renderToStaticMarkup(<CharterSummary charter={charterFile({ ...emptyCharter, limits: ' <script>test</script> ' })} />)
  expect(html).toContain('Spending rules you declare: &lt;script&gt;test&lt;/script&gt;')
  expect(html).not.toContain('<script>')
  expect(renderToStaticMarkup(<CharterSummary charter={charterFile(emptyCharter)} />)).not.toContain('Spending rules')
})
