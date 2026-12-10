'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const links = [['/marketplace', 'Agents'], ['/marketplace2', 'Paid APIs'], ['/ranking', 'Ranking'], ['/new', 'Build'], ['/for-agents', 'For developers']] as const
export function MarketplaceNav() {
  const pathname = usePathname()
  return <>{links.map(([href, label]) => <Link key={href} href={href} aria-current={pathname === href || pathname.startsWith(`${href}/`) ? 'page' : undefined}>{label}</Link>)}</>
}
