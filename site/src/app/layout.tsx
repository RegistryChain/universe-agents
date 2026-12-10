import type { Metadata } from 'next'
import { Inter, Roboto_Mono } from 'next/font/google'
import Link from 'next/link'
import React from 'react'

import { BscScanLink } from '@/components/BscScan'
import { PageTransition } from '@/components/motion/PageTransition'
import { DotField } from '@/components/wow/DotField'
import { Logo } from '@/components/Logo'
import { CONTRACT } from '@/lib/bsc/config'
import { WalletButton, WalletProvider } from '@/wallet'

import './globals.css'

// Inter for text, Roboto Mono for names and ids.
const heading = Inter({ subsets: ['latin'], variable: '--font-heading' })
const mono = Roboto_Mono({ subsets: ['latin'], variable: '--font-mono' })
const isV2 = process.env.OPENAGENT_V2 === '1'

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || 'https://openagent.ing'),
  title: { default: 'Open Agent · Autonomous Agent Corporations on BNB Chain', template: '%s · Open Agent' },
  description:
    'Build Your Agent Corp. Your Agent ID name, an ERC-8004 identity, a stated intent, its own wallet and accountable people behind it, so anyone can check an agent before they pay it, all on BNB Chain.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html className={`${heading.variable} ${mono.variable}`} lang="en">
      <body className={isV2 ? 'marketplace-v2' : undefined}>
        <WalletProvider>
          <a className="skip-link" href="#main-content">Skip to content</a>
          {!isV2 && <DotField />}
          <header className="site-header">
            <Link aria-label="Open Agent home" className="logo" href="/">
              <Logo />
              <span className="brand-wordmark">Open <em>Agent</em><small className="brand-descriptor">{isV2 ? 'Agent marketplace · v2' : 'Autonomous Agent Corporations'}</small></span>
            </Link>
            <nav aria-label="Main navigation">
              {isV2 ? <>
                <Link href="/marketplace">Agents</Link>
                <Link href="/marketplace2">Paid APIs</Link>
                <Link href="/new">Build</Link>
                <Link href="/for-agents">For developers</Link>
              </> : <><Link href="/marketplace">Marketplace</Link>
              <Link href="/new">Build</Link>
              <Link href="/toolkit">Toolkit</Link>
              <Link href="/verify">Verify</Link>
              <Link href="/names">name.ai</Link>
              <Link href="/check">Trust check</Link>
              <Link href="/for-agents">For agents</Link></>}
            </nav>
            <div className="header-account"><Link href="/mine">My Open Agent</Link><WalletButton /></div>
          </header>
          <main id="main-content"><PageTransition>{children}</PageTransition></main>
          <footer className="site-footer">
            <div className="footer-brand"><Link href="/" className="logo"><Logo size={28} /><span>Open Agent</span></Link><p>Autonomous Agent Corporations</p><span className="footer-note">An identity. A purpose. Open for business.</span></div>
            <div className="footer-links">
            {isV2 && <><Link href="/toolkit">Toolkit</Link><Link href="/names">Agent names</Link><Link href="/verify">Verify identity</Link><Link href="/check">Trust check</Link><Link href="/ranking">How ranking works</Link></>}
            <a href="/company.md">About</a>
            <a href="/demo">Pitch deck</a>
            <a href="/demo.mp4">Demo video</a>
            <Link href="/trust">Why trust it</Link>
            <Link href="/contract">Work orders</Link>
            <Link href="/stats">Stats</Link>
            <a href="https://github.com/RegistryChain/universe-agents" rel="noreferrer" target="_blank">
              Source on GitHub
            </a>
            {CONTRACT ? (
              <BscScanLink kind="address" value={`${CONTRACT}#code`}>
                Contract on BscScan
              </BscScanLink>
            ) : (
              <span>OpenAgenting: not configured</span>
            )}
            <a href="/llms.txt">llms.txt</a>
            <a href="/for-agents#mcp">MCP server <span aria-hidden>↗</span></a>
            </div>
            <div className="footer-bottom"><span>OPEN AGENT / OPEN INFRASTRUCTURE</span><span>Built for agents. Accountable to people.</span></div>
          </footer>
        </WalletProvider>
      </body>
    </html>
  )
}
