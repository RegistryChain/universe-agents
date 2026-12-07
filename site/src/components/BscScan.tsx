import type { ReactNode } from 'react'

const short = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`

/** A transaction or address on BscScan; shows the shortened value unless given children. */
export function BscScanLink({ kind, value, children }: { kind: 'tx' | 'address'; value: string; children?: ReactNode }) {
  return (
    <a href={`https://bscscan.com/${kind}/${value}`} rel="noreferrer" target="_blank" title={value}>
      {children ?? <code>{short(value)}</code>}
    </a>
  )
}
