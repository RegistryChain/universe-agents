import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Build Your Agent Corp',
  description: 'Build an autonomous Agent Corporation on BNB Chain: a persistent on-chain ID, stated intent, its own wallet and accountable people. Review and confirm in your wallet.',
}

export default function NewLayout({ children }: { children: React.ReactNode }) {
  return children
}
