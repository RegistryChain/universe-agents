import { preferredHolder } from '@/components/agent/presentation'
import type { RowNames } from '@/lib/directory/names'
import type { DirectorySort } from '@/lib/directory/query'
import { type DirectoryRow, initialsOf } from '@/lib/directory/rows'
import Link from 'next/link'
import React, { useState } from 'react'

import classes from './index.module.scss'

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`

/** The record's image; else initials. */
const RowAvatar: React.FC<{ row: DirectoryRow }> = ({ row }) => {
  const [broken, setBroken] = useState(false)
  if (row.image && !broken) {
    return (
      <img
        alt=""
        className={`${classes.ava} ${classes.avaImg}`}
        loading="lazy"
        onError={() => setBroken(true)}
        referrerPolicy="no-referrer"
        src={row.image}
      />
    )
  }
  return (
    <span aria-hidden className={`${classes.ava} ${classes.avaAgent}`}>
      {initialsOf(row.name)}
    </span>
  )
}

export const DirectoryTable: React.FC<{
  rows: DirectoryRow[]
  names: RowNames
  /** Lowercase wallets that hold a Binance KYC token (BAB). */
  kyc: string[]
  /** Without `onSort` the Registered column is a plain header (a short list). */
  sort?: DirectorySort
  onSort?: (sort: DirectorySort) => void
}> = ({ rows, names, kyc, sort = 'best', onSort }) => {
  const dir = sort === 'old' ? 'ascending' : sort === 'new' ? 'descending' : 'none'
  // Newest, oldest, then back to the most complete profiles.
  const next: DirectorySort = sort === 'new' ? 'old' : sort === 'old' ? 'best' : 'new'
  return (
    <div className={classes.tbl}>
      <table className={classes.table}>
        <thead>
          <tr>
            <th>Agent</th>
            <th>Agent ID name</th>
            <th className={classes.hideSm}>Owner</th>
            <th>Status</th>
            <th aria-sort={onSort ? dir : undefined} className={`${classes.right} ${classes.hideSm}`}>
              {onSort ? (
                <button className={classes.sortBtn} onClick={() => onSort(next)} type="button">
                  Registered
                  <span aria-hidden className={classes.sortIcon}>
                    {dir === 'ascending' ? '↑' : dir === 'descending' ? '↓' : '↕'}
                  </span>
                </button>
              ) : (
                'Registered'
              )}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className={classes.empty} colSpan={5}>
                No agents match this search.
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              // No prefetch on row links: 25 rows would fetch 50 pages on every view.
              const href = `/agent/${row.agentId}`
              // Prefer a claimed name even when the other wallet holds an unclaimed Agent ID.
              const { holder } = preferredHolder(names, row.owner, row.agentWallet)
              return (
                <tr className={classes.rowLink} key={row.agentId}>
                  <td>
                    <div className={classes.nm}>
                      <RowAvatar row={row} />
                      <div className={classes.nmText}>
                        <Link className={classes.nmName} href={href} prefetch={false}>
                          {row.name}
                        </Link>
                        <span className={classes.mono}>#{row.agentId}</span>
                      </div>
                    </div>
                  </td>
                  <td className={classes.nowrap}>
                    {holder?.handle ? (
                      <Link className={`${classes.badge} ${classes.kind_agent}`} href={`/name/${holder.handle}`} prefetch={false}>
                        {holder.handle}.ai
                      </Link>
                    ) : (
                      <Link className={classes.muted} href={`${href}#claim`} prefetch={false}>
                        {holder ? 'Holds an Agent ID · Claim' : 'Claim'}
                      </Link>
                    )}
                  </td>
                  <td className={`${classes.mono} ${classes.hideSm}`}>
                    {row.owner ? (
                      <a href={`https://bscscan.com/address/${row.owner}`} rel="noreferrer" target="_blank" title={row.owner}>
                        {short(row.owner)}
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className={classes.status}>
                    <span aria-hidden className={`${classes.dot} ${classes.dotOk}`} />
                    Registered
                    {holder?.handle && (
                      <div className={classes.kyc}>
                        <span aria-hidden>✓ </span>
                        Page claimed
                      </div>
                    )}
                    {(kyc.includes(row.owner.toLowerCase()) || kyc.includes(row.agentWallet.toLowerCase())) && (
                      <Link
                        className={classes.kyc}
                        href="/trust#kyc"
                        prefetch={false}
                        title="This agent's wallet holds a Binance Account Bound token: a person who passed Binance's identity check stands behind it. No personal data is shown. Read live from BNB Chain. Click to read what the mark means."
                      >
                        <span aria-hidden>✓ </span>
                        Owner KYC · BAB
                      </Link>
                    )}
                  </td>
                  <td className={`${classes.right} ${classes.mono} ${classes.hideSm}`}>{row.formed || '—'}</td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}
