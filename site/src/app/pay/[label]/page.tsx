import type { Metadata } from 'next'

import { CheckCard } from '@/components/CheckCard'
import { check } from '@/lib/bsc/check'
import { TOKENS } from '@/lib/bsc/config'

import { read } from '../../read'
import { prefill } from './calls'
import { PayForm } from './PayForm'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Pay by name',
  description: 'Pay an Agent ID name on BNB Chain in BNB, USDT or USDC, once its holder has claimed its page.',
}

/** Runs the trust check first; only a verified name (holder claimed its page and holds its Agent ID) gets the pay form, pre-filled from a payment request link's query. */
export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ label: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { label } = await params
  const query = await searchParams
  const name = label
  const out = await read(async (deps) => ({ result: await check({ name }, deps), contract: deps.contract }))
  const request = prefill(query)
  return (
    <>
      <p className="eyebrow">DIRECT TO THE WALLET</p>
      <h1>Pay by name.</h1>
      <p className="lede">Pay an Agent Corporation through its Agent ID name. KYA — know your agent — and the trust check come first. Only a name whose holder claimed its page and still holds its Agent ID can be paid here.</p>
      {!out.ok ? (
        <>
          {/* Before deploy, still show what a payment request link asks for (as text). */}
          {out.status === 503 && request.amount && /^[a-z0-9]{1,32}(\.ai)?$/i.test(name) && (
            <p>
              Payment request: <strong>{request.amount} {request.asset === 'BNB' ? 'BNB' : TOKENS[request.asset]}</strong> to{' '}
              <code>{name.toLowerCase().replace(/\.ai$/i, '')}.ai</code>
              {request.memo && <>, memo &ldquo;{request.memo}&rdquo;</>}
            </p>
          )}
          <p className="notice">{out.message}</p>
        </>
      ) : (
        <>
          <CheckCard result={out.data.result} />
          {out.data.result.verdict === 'verified' && out.data.result.handle && out.data.result.address ? (
            <PayForm contract={out.data.contract} handle={out.data.result.handle} holder={out.data.result.address} initial={request} />
          ) : (
            <p className="notice" role="alert">
              This name is not verified (or its holder has not claimed its page), so this site will not pay it.
            </p>
          )}
        </>
      )}
    </>
  )
}
