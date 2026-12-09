import type { ComponentType } from 'react'
import { Mailbox } from './Mailbox'
import { Connect } from './Connect'
import { Overview } from '@/components/treasury/Overview'
import { WalletAndLimits } from '@/components/treasury/WalletAndLimits'
import { Activity } from '@/components/treasury/Activity'

export type ConsoleTabProps = { agentId: string; owner: string; agentWallet: string; name: string; composeEnabled: boolean; emailEnabled: boolean }
export const CONSOLE_TABS: { id: string; label: string; component: ComponentType<ConsoleTabProps> }[] = [
  { id: 'overview', label: 'Overview', component: Overview },
  { id: 'wallet', label: 'Wallet and limits', component: WalletAndLimits },
  { id: 'mailbox', label: 'Mailbox', component: Mailbox },
  { id: 'activity', label: 'Activity', component: Activity },
  { id: 'connect', label: 'Connect', component: Connect },
]
