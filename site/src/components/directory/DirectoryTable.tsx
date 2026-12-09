import { preferredHolder } from '@/components/agent/presentation'
import type { RowNames } from '@/lib/directory/names'
import type { DirectorySort } from '@/lib/directory/query'
import { type DirectoryRow, initialsOf } from '@/lib/directory/rows'
import Link from 'next/link'
import React, { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

import classes from './index.module.scss'

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`

/** The record's image; else initials. */
const RowAvatar: React.FC<{ row: DirectoryRow }> = ({ row }) => {
  const [brokenImage, setBrokenImage] = useState<string | null>(null)
  if (row.image && row.image !== brokenImage) {
    return (
      <img
        alt=""
        className={`${classes.ava} ${classes.avaImg}`}
        loading="lazy"
        onError={() => setBrokenImage(row.image)}
        // A cached failure can happen before React attaches the error handler.
        ref={(el) => {
          if (el?.complete && !el.naturalWidth) setBrokenImage(row.image)
        }}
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
  const reduced = useReducedMotion()
  const dir = sort === 'old' ? 'ascending' : sort === 'new' ? 'descending' : 'none'
  // Newest, oldest, then back to the most complete profiles.
  const next: DirectorySort = sort === 'new' ? 'old' : sort === 'old' ? 'best' : 'new'
  return (
    <div className={classes.tbl} tabIndex={0} role="region" aria-label="Corporations. Scroll horizontally to see all details.">
      <table className={classes.table}>
        <thead>
          <tr>
            <th>Agent Corporation</th>
            <th>Identity</th>
            <th className={classes.hideSm}>Owner</th>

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
            <th className={classes.right}>Details</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className={classes.empty} colSpan={5}>
                No corporations match this search.
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              // No prefetch on row links: 25 rows would fetch 50 pages on every view.
              const href = `/agent/${row.agentId}`
              // Prefer a claimed name even when the other wallet holds an unclaimed Agent ID.
              const { holder } = preferredHolder(names, row.owner, row.agentWallet)
              return (
                <motion.tr className={classes.rowLink} key={row.agentId} initial={false} whileHover={reduced ? undefined : { backgroundColor: '#272a32' }} whileTap={reduced ? undefined : { backgroundColor: '#30333b' }}>
                  <td>
                    <div className={classes.nm}>
                      <RowAvatar row={row} />
                      <div className={classes.nmText}>
                        <Link className={classes.nmName} href={href} prefetch={false}>
                          {row.name}
                        </Link>
                        {/* The agent's own entity.id name is its ID; the bare number shows only when the index has no name for it. */}
                        <span className={`${classes.mono} ${classes.entityId}`} title={row.entityId || undefined}>{row.entityId || `#${row.agentId}`}</span>
                      </div>
                    </div>
                  </td>
                  <td className={classes.nowrap}>
                    {(kyc.includes(row.owner.toLowerCase()) || kyc.includes(row.agentWallet.toLowerCase())) && <Link className={classes.kyc} href="/trust#kyc" prefetch={false} title="Owner KYC evidence: this wallet holds a Binance Account Bound token, read live from BNB Chain.">✓ Owner KYC (Binance)</Link>}
                    {holder?.handle && <Link className={`${classes.badge} ${classes.kind_agent}`} href={`/name/${holder.handle}`} prefetch={false}>{holder.handle}.ai</Link>}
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
                  <td className={`${classes.right} ${classes.mono} ${classes.hideSm}`}>{row.formed || '—'}</td>
                  <td className={classes.right}><Link className={classes.viewLink} href={href} prefetch={false} aria-label={`View ${row.name}`}>View <span aria-hidden>↗</span></Link></td>
                </motion.tr>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}
