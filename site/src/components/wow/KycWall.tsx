import { getKycWall } from '@/lib/directory/kycWall'
import { KycWallClient } from './KycWallClient'

/** Async server component. Mount directly in a server page, optionally inside Suspense. */
export async function KycWall() {
  const data = await getKycWall()
  if (data.agents.length < 8) return null
  return <KycWallClient {...data} />
}
