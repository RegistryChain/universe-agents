'use client'

import { useEffect, useState } from 'react'

export async function readResponse<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(typeof body?.error === 'string' ? body.error : 'The request could not be completed. Try again.')
  if (!body) throw new Error('The response could not be read. Try again.')
  return body as T
}
export function useRemote<T>(url: string | null) {
  const [attempt, retry] = useState(0)
  const [result, setResult] = useState<{ url: string; attempt: number; data?: T; error?: string }>()
  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    fetch(url, { signal: controller.signal }).then(readResponse<T>).then(data => {
      if (!controller.signal.aborted) setResult({ url, attempt, data })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ url, attempt, error: error instanceof Error ? error.message : 'The request could not be completed. Try again.' })
    })
    return () => controller.abort()
  }, [url, attempt])
  return { ...(result?.url === url && result?.attempt === attempt ? result : {}), retry: () => retry(n => n + 1) }
}
