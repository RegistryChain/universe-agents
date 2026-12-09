'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Avatar } from '@/components/Avatar'
import { CopyText } from '@/components/CopyText'
import { useWallet } from '@/wallet'
import { CONSOLE_TABS, type ConsoleTabProps } from './tabs'
import styles from './Console.module.css'

export function ConsoleShell(props: ConsoleTabProps & { image: string; emailAlias?: string }) {
  const { address } = useWallet()
  const requestedTab = useSearchParams().get('tab')
  const tab = CONSOLE_TABS.some((t) => t.id === requestedTab) ? requestedTab : 'overview'
  return <div className={styles.console}>
    <p className="eyebrow">AGENT CORP CONSOLE</p>
    <Link href={`/agent/${props.agentId}`}>← Public agent page</Link>
    <header className={`record-section ${styles.header}`}>
      <div className={styles.identity}><Avatar name={props.name} image={props.image} /><div><h1>{props.name}</h1><span className="pill">Registered · #{props.agentId}</span></div></div>
      <div className={styles.facts}>
        <div><span className="eyebrow">Agent wallet</span>{props.agentWallet ? <CopyText text={props.agentWallet} /> : <p>Not registered</p>}</div>
        <div><span className="eyebrow">Email</span><CopyText text={`${props.agentId}@openagent.ing`} />{props.emailAlias && <CopyText text={props.emailAlias} />}</div>
        <div><span className="eyebrow">API for agents</span><CopyText text="https://openagent.ing/api/mcp" /></div>
      </div>
    </header>
    <div className={styles.workspace}>
      <nav className={styles.nav} aria-label="Agent console">{CONSOLE_TABS.map((item) => <Link key={item.id} className="btn btn-ghost" aria-current={tab === item.id ? 'page' : undefined} href={`/console/${props.agentId}?tab=${item.id}`} scroll={false}>{item.label}</Link>)}</nav>
      <div className={styles.tabContent} key={`${props.agentId}:${address?.toLowerCase() ?? 'disconnected'}`}>
        {CONSOLE_TABS.map(({ id, component: Component }) => <div key={id} hidden={id !== tab}>{(id === tab || id === 'mailbox') && <Component agentId={props.agentId} owner={props.owner} agentWallet={props.agentWallet} name={props.name} composeEnabled={props.composeEnabled} emailEnabled={props.emailEnabled} />}</div>)}
      </div>
    </div>
  </div>
}
