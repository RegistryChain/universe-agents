import type { Metadata } from 'next'
import { Inter, Roboto_Mono } from 'next/font/google'
import Link from 'next/link'
import React from 'react'

import { BscScanLink } from '@/components/BscScan'
import { Logo } from '@/components/Logo'
import { CONTRACT } from '@/lib/bsc/config'
import { WalletButton, WalletProvider } from '@/wallet'

import './globals.css'

// Inter for text, Roboto Mono for names and ids.
const heading = Inter({ subsets: ['latin'], variable: '--font-heading' })
const mono = Roboto_Mono({ subsets: ['latin'], variable: '--font-mono' })

export const metadata: Metadata = {
  metadataBase: new URL('https://universe-names.vercel.app'),
  title: { default: 'Universe Agents · every agent on BNB Chain, under its name.ai', template: '%s · Universe Agents' },
  description:
    'The directory of ERC-8004 agents on BNB Chain. An Agent ID holder claims its page, links its agent and is paid by its own name.ai, after a trust check anyone can run.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html className={`${heading.variable} ${mono.variable}`} lang="en">
      <body>
        <WalletProvider>
          <header className="site-header">
            <Link aria-label="Universe Agents home" className="logo" href="/">
              <Logo />
              <span>
                universe<em> agents</em>
              </span>
            </Link>
            <nav aria-label="Main navigation">
              <Link href="/">Directory</Link>
              <Link href="/names">Names</Link>
              <Link href="/new">Register</Link>
              <Link href="/mine">My agents</Link>
              <Link href="/check">Check</Link>
              <Link href="/for-agents">For agents</Link>
              <Link href="/trust">Trust</Link>
            </nav>
            <WalletButton />
          </header>
          <main>{children}</main>
          <footer className="site-footer">
            <a href="https://github.com/RegistryChain/universe-agents" rel="noreferrer" target="_blank">
              Source on GitHub
            </a>
            {CONTRACT ? (
              <BscScanLink kind="address" value={`${CONTRACT}#code`}>
                UniverseNames on BscScan
              </BscScanLink>
            ) : (
              <span>UniverseNames: not configured</span>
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
