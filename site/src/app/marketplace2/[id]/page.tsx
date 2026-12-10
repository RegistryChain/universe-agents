import type { Metadata } from 'next'
import { ServiceDetail } from '@/components/market2/ServiceDetail'

export const metadata: Metadata = {
  title: 'Paid service',
  description: 'Inspect endpoint prices, live payment checks and the wallets a service is paid to.',
}
export default async function PaidService({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <ServiceDetail id={id} />
}
