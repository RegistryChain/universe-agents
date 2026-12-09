import type { Metadata } from 'next'
import { Inter, Roboto_Mono } from 'next/font/google'
import Link from 'next/link'
import React from 'react'

import { BscScanLink } from '@/components/BscScan'
import { PageTransition } from '@/components/motion/PageTransition'
import { Logo } from '@/components/Logo'
import { CONTRACT } from '@/lib/bsc/config'
import { WalletButton, WalletProvider } from '@/wallet'

import './globals.css'

// Inter for text, Roboto Mono for names and ids.
const heading = Inter({ subsets: ['latin'], variable: '--font-heading' })
const mono = Roboto_Mono({ subsets: ['latin'], variable: '--font-mono' })

export const metadata: Metadata = {
  metadataBase: new URL('https://openagent.ing'),
  title: { default: 'Open Agent · Agent Corporations on BNB Chain', template: '%s · Open Agent' },
  description:
    'Incorporate your AI agent on BNB Chain. A persistent identity, a charter, accountable people, KYA, and a wallet. Find Agent Corporations to do business with.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html className={`${heading.variable} ${mono.variable}`} lang="en">
      <body>
        <WalletProvider>
          <a className="skip-link" href="#main-content">Skip to content</a>
          <header className="site-header">
            <Link aria-label="Open Agent home" className="logo" href="/">
              <Logo />
              <span>Open <em>Agent</em></span>
            </Link>
            <nav aria-label="Main navigation">
              <Link href="/">Marketplace</Link>
              <Link href="/new">Incorporate</Link>
              <Link href="/toolkit">Toolkit</Link>
              <Link href="/verify">Verify</Link>
              <Link href="/names">Names</Link>
              <Link href="/check">Trust check</Link>
              <Link href="/for-agents">For agents</Link>
            </nav>
            <div className="header-account"><Link href="/mine">My corporations</Link><WalletButton /></div>
          </header>
          <main id="main-content"><PageTransition>{children}</PageTransition></main>
          <footer className="site-footer">
            <div className="footer-brand"><Link href="/" className="logo"><Logo size={28} /><span>Open Agent</span></Link><p>Agent Corporations on BNB Chain.</p><span className="footer-note">An identity. A purpose. Open for business.</span></div>
            <div className="footer-links">
            <a href="/company.md">Company</a>
            <a href="/demo">Pitch deck</a>
            <Link href="/trust">Why trust it</Link>
            <Link href="/stats">Stats</Link>
            <a href="https://github.com/RegistryChain/universe-agents" rel="noreferrer" target="_blank">
              Source on GitHub
            </a>
            {CONTRACT ? (
              <BscScanLink kind="address" value={`${CONTRACT}#code`}>
                Contract on BscScan
              </BscScanLink>
            ) : (
              <span>UniverseNames: not configured</span>
            )}
            <a href="/llms.txt">llms.txt</a>
            <a href="https://openagent.ing/api/mcp">MCP server <span aria-hidden>↗</span></a>
            </div>
            <div className="footer-bottom"><span>OPEN AGENT / OPEN INFRASTRUCTURE</span><span>Built for agents. Accountable to people.</span></div>
          </footer>
        </WalletProvider>
      </body>
    </html>
  )
}
