import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Page not found',
  description: 'This name or agent could not be found. Return to the Universe Agents directory to search again.',
}

export default function NotFound() {
  return (
    <section aria-labelledby="not-found-heading" className="notice">
      <p className="eyebrow">404 · Page not found</p>
      <h1 id="not-found-heading">No page here</h1>
      <p>This name or agent could not be found. Check the address or return to the directory.</p>
      <Link className="btn" href="/">Explore agents</Link>
    </section>
  )
}
