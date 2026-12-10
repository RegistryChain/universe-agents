import type { Metadata } from 'next'
import { Catalogue } from '@/components/market2/Catalogue'
import { parseMarketState } from '@/components/market2/helpers'

export const metadata: Metadata = {
  title: 'Paid services',
  description: 'APIs and agents that charge per request over x402. Compare prices, payment networks and live endpoint checks.',
}
export default async function PaidServices({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]))
  return <Catalogue state={parseMarketState(raw)} />
}
