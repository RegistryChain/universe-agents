import Link from 'next/link'
import styles from './MarketSwitch.module.scss'

export function MarketSwitch({ current }: { current: 'marketplace' | 'marketplace2' }) {
  return <nav aria-label="Marketplaces" className={styles.switch}>
    <Link href="/marketplace" aria-current={current === 'marketplace' ? 'page' : undefined}>Agents</Link>
    <Link href="/marketplace2" aria-current={current === 'marketplace2' ? 'page' : undefined}>Paid APIs</Link>
    <Link href="/ranking" className={styles.method}>How ranking works <span aria-hidden>↗</span></Link>
  </nav>
}
