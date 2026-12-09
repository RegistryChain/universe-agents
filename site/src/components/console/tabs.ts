import type { ComponentType } from 'react'
import { Mailbox } from './Mailbox'
import { Connect } from './Connect'

export type ConsoleTabProps = { agentId: string; owner: string; agentWallet: string; name: string; composeEnabled: boolean; emailEnabled: boolean }
export const CONSOLE_TABS: { id: string; label: string; component: ComponentType<ConsoleTabProps> }[] = [
  { id: 'mailbox', label: 'Mailbox', component: Mailbox },
  { id: 'connect', label: 'Connect', component: Connect },
]
