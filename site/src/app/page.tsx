import { loadDirectory } from '@/app/actions'
import { Directory } from '@/components/directory/Directory'
import { parseDirectoryQuery } from '@/lib/directory/query'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

// The page of agents comes with the HTML, so the rows do not wait for the scripts to load and run.
export default async function Home({ searchParams }: Props) {
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]))
  const data = await loadDirectory(raw).catch(() => ({ kyc: [], names: {}, status: 'unavailable' as const }))
  return <Directory data={data} query={parseDirectoryQuery(raw)} />
}
