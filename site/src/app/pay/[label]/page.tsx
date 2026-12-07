import type { Metadata } from 'next'

import { CheckCard } from '@/components/CheckCard'
import { check } from '@/lib/bsc/check'

import { read } from '../../read'
import { PayForm } from './PayForm'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Pay by name · universe.eth',
  description: 'Pay a verified universe name on BNB Chain in BNB, USDT or USDC.',
}

/** Runs the trust check first; only a verified name gets the pay form. */
export default async function PayPage({ params }: { params: Promise<{ label: string }> }) {
  const { label } = await params
  const out = await read(async (deps) => ({ result: await check({ name: label }, deps), contract: deps.contract }), [label])
  return (
    <>
      <h1>Pay by name</h1>
      <p className="lede">The trust check runs first. Only a verified name can be paid here.</p>
      {!out.ok ? (
        <p className="notice">{out.message}</p>
      ) : (
        <>
          <CheckCard result={out.data.result} />
          {out.data.result.verdict === 'verified' && out.data.result.label && out.data.result.address ? (
            <PayForm contract={out.data.contract} holder={out.data.result.address} label={out.data.result.label} />
          ) : (
            <p className="notice" role="alert">
              This name is not verified, so this site will not pay it.
            </p>
          )}
        </>
      )}
    </>
  )
}
