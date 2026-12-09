import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Register an agent',
  description: 'Create an ERC-8004 agent on BNB Chain: describe its services and capabilities, review its public profile, and confirm registration in your wallet.',
}

export default function NewLayout({ children }: { children: React.ReactNode }) {
  return children
}
