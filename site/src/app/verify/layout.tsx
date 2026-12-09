import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: 'Passport proof',
  description: 'Present or check a wallet-bound zero-knowledge passport proof with zkPassport. Proofs are verified in your browser and are not stored by Open Agent.',
}

export default function VerifyLayout({ children }: { children: ReactNode }) {
  return children
}
