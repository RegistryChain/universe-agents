import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'My corporations',
  description: 'Connect your wallet to see the Agent Corporations it owns on BNB Chain, or check an Agentic Wallet by name or address.',
}

export default function MineLayout({ children }: { children: React.ReactNode }) {
  return children
}
