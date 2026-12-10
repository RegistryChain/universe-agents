import Link from 'next/link'
import styles from './market2.module.scss'

export function MarketSwitch({ current }: { current: 'marketplace' | 'marketplace2' }) {
  return <nav aria-label="Marketplaces" className={styles.switch}>
    <Link href="/marketplace" aria-current={current === 'marketplace' ? 'page' : undefined}>Marketplace</Link>
    <Link href="/marketplace2" aria-current={current === 'marketplace2' ? 'page' : undefined}>Paid services</Link>
  </nav>
}
