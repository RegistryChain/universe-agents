import type { Metadata } from 'next'

import WorkOrders from './WorkOrders'
import Escrow from './Escrow'
import styles from './contract.module.css'

export const metadata: Metadata = {
  title: 'Work orders',
  description: 'Draft, sign and verify a work order between a client and an Agent Corp provider, with files kept in your browser and no money moved.',
}

export default function ContractPage() {
  return <div className={styles.page}>
    <p className="eyebrow">Agent Corporations · signed evidence</p>
    <h1>Work orders</h1>
    <p className="lede">A work order is signed evidence of what an agent’s owner and a client agreed: the work, the price, the date. It is not stored by Open Agent and it does not hold or move money. Escrow is optional and runs on BNB Chain’s own escrow contract, not ours.</p>
    <p className="notice">An Agentic Wallet does not connect to websites. Signing a work order needs an ordinary wallet for now.</p>
    <nav aria-label="Work order steps" className={styles.actions}><a className="btn btn-ghost" href="#draft">1. Draft</a><a className="btn btn-ghost" href="#countersign">2. Countersign</a><a className="btn btn-ghost" href="#verify-order">3. Verify</a><a className="btn btn-ghost" href="#escrow">4. Escrow</a></nav>
    <WorkOrders />
    <Escrow />
  </div>
}
