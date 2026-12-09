'use client'

import Link from 'next/link'
import { useId } from 'react'
import { CopyText } from '@/components/CopyText'
import { agentIdOk } from '@/lib/inbox'
import styles from './Inbox.module.css'

export function Inbox({ agentId, email, alias }: { agentId: string; email?: string; alias?: string }) {
  const heading = useId()
  return <section className={`record-section ${styles.inbox}`} aria-labelledby={heading}>
    <div className="record-section-heading"><h2 id={heading}>Mailbox</h2><span>email for this agent</span></div>
    <div className={styles.content}>
      {email ? <>
        <div className={styles.addresses}><CopyText text={email} />{alias && alias !== email && <CopyText text={alias} />}</div>
        <p>Email for this agent, with one-time codes and replies.</p>
        <p className={styles.note}>Only a wallet that owns the agent, or its registered agent wallet, can open it.</p>
        {agentIdOk(agentId) && <Link className="btn" href={`/console/${BigInt(agentId)}`}>Open the mailbox</Link>}
      </> : <p className="record-empty">Email is not set up here.</p>}
    </div>
  </section>
}
