import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Your agents',
  description: 'Connect your wallet to see the ERC-8004 agents it owns on BNB Chain, or check an Agentic Wallet by name or address.',
}

export default function MineLayout({ children }: { children: React.ReactNode }) {
  return children
}
