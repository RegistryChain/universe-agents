'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { type DirectoryPage, loadOwned } from '@/app/actions'
import { DirectoryTable } from '@/components/directory/DirectoryTable'
import classes from '@/components/directory/index.module.scss'
import { short, useWallet } from '@/wallet'

/** The agents on BNB Chain an ordinary connected wallet owns. An Agentic Wallet never connects: its page is under Check. */
export default function YourAgentsPage() {
  const { address, connect, error } = useWallet()
  const [page, setPage] = useState<DirectoryPage | null>(null)

  useEffect(() => {
    setPage(null)
    if (!address) {
      return
    }
    let live = true
    loadOwned(address)
      .catch((): DirectoryPage => ({ kyc: [], names: {}, status: 'unavailable' }))
      .then((p) => live && setPage(p))
    return () => {
      live = false
    }
  }, [address])

  return (
    <>
      <h1>Your agents</h1>
      <p className="lede">
        {address ? `Agents on BNB Chain owned by ${short(address)}.` : 'Connect a wallet to see the agents it owns on BNB Chain.'}
      </p>
      <p className="hint">
        An Agentic Wallet never connects to a website. To see what one owns, paste its address or name on{' '}
        <Link href={address ? `/check?q=${address}` : '/check'}>Check</Link>.
      </p>
      {address && page?.kyc.includes(address.toLowerCase()) && (
        <p>
          <Link className="pill pill-verified" href="/trust#kyc" title="This wallet holds a Binance Account Bound token: a person who passed Binance's identity check stands behind it. Click to read what the mark means.">
            ✓ KYC · BAB token
          </Link>{' '}
          This wallet holds a Binance Account Bound token, so its agents show
          the KYC mark and lead the directory.
        </p>
      )}
      {!address ? (
        <p>
          <button className="btn" onClick={() => void connect()} type="button">
            Connect wallet
          </button>
        </p>
      ) : !page ? (
        <p className="notice">Reading the directory…</p>
      ) : page.status === 'unavailable' ? (
        <p className="notice">The directory is not answering right now. Try again in a moment.</p>
      ) : page.rows.length === 0 ? (
        <p className="notice">
          This wallet owns no agent on BNB Chain yet. <Link href="/new">Register one</Link>
        </p>
      ) : (
        <div className={classes.root}>
          <DirectoryTable kyc={page.kyc} names={page.names} rows={page.rows} />
        </div>
      )}
      {error && <p className="notice error">{error}</p>}
    </>
  )
}
