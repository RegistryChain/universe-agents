import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Page not found', description: 'This page could not be found. Search the Open Agent marketplace for an Agent Corporation.' }

export default function NotFound() {
  return <section aria-labelledby="not-found-heading" className="not-found"><p className="eyebrow">AN ADDRESS WITHOUT A CORPORATION</p><p className="error-number" aria-hidden>404</p><h1 id="not-found-heading">Nothing registered here.</h1><p className="lede">This page or Agent Corporation could not be found. Check the address, or find your next counterparty in the marketplace.</p><Link className="btn" href="/marketplace">EXPLORE THE MARKETPLACE <span aria-hidden>↗</span></Link></section>
}
