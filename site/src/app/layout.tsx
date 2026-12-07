import type { Metadata } from 'next'
import { JetBrains_Mono, Space_Grotesk } from 'next/font/google'
import Link from 'next/link'
import React from 'react'

import { BscScanLink } from '@/components/BscScan'
import { Logo } from '@/components/Logo'
import { CONTRACT } from '@/lib/bsc/config'
import { WalletButton, WalletProvider } from '@/wallet'

import './globals.css'

const heading = Space_Grotesk({ subsets: ['latin'], variable: '--font-heading' })
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' })

export const metadata: Metadata = {
  metadataBase: new URL('https://universe-names.vercel.app'),
  title: 'universe.eth · names for Agentic Wallets',
  description:
    'Give your Agentic Wallet a name every agent can check: universe names on BNB Chain for Agent ID holders, paid by name. Every ERC-8004 agent on Ethereum has one too.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html className={`${heading.variable} ${mono.variable}`} lang="en">
      <body>
        <WalletProvider>
          <header>
            <Link aria-label="universe.eth home" className="logo" href="/">
              <Logo />
              <span>
                universe<em>.eth</em>
              </span>
            </Link>
            <nav>
              <Link href="/check">Check</Link>
              <Link href="/for-agents">For agents</Link>
              <Link href="/stats">Stats</Link>
              <Link href="/trust">Trust</Link>
              <Link href="/agents">Ethereum agents</Link>
            </nav>
            <WalletButton />
          </header>
          <main>{children}</main>
          <footer>
            <a href="https://github.com/RegistryChain/universe-agents" rel="noreferrer" target="_blank">
              Source on GitHub
            </a>
            {CONTRACT ? (
              <BscScanLink kind="address" value={`${CONTRACT}#code`}>
                UniverseNames on BscScan
              </BscScanLink>
            ) : (
              <span>UniverseNames: not deployed yet</span>
            )}
            <a href="/llms.txt">llms.txt</a>
            <span>
              MCP: <code>https://universe-names.vercel.app/api/mcp</code>
            </span>
          </footer>
        </WalletProvider>
      </body>
    </html>
  )
}
