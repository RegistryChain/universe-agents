'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

/** The not-found boundary receives no route params; only the public label is read from the path. */
export function NameNotFound({ fallback }: { fallback: ReactNode }) {
  const pathname = usePathname()
  const match = pathname?.match(/^\/name\/([^/]+)\/?$/)
  let handle = ''
  try {
    handle = match ? decodeURIComponent(match[1]!).toLowerCase().replace(/\.ai$/, '') : ''
  } catch {
    return fallback
  }
  if (!/^[a-z0-9]{1,32}$/.test(handle)) return fallback

  return (
    <section aria-labelledby="name-not-found-heading" className="not-found">
      <p className="error-number" aria-hidden>404</p>
      <h1 id="name-not-found-heading">{handle}.ai is not a registered Agent ID name.</h1>
      <p className="lede">Agent ID names are issued in the Binance App. Once a name is registered, its holder can claim its page here.</p>
      <p><Link href="/names">View Agent ID names</Link> · <Link href="/">Back to home</Link></p>
    </section>
  )
}
