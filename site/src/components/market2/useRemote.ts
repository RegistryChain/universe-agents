'use client'

import { useEffect, useState } from 'react'

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message) }
}
export async function readResponse<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(typeof body?.error === 'string' ? body.error : 'The request could not be completed. Try again.', response.status)
  if (!body) throw new ApiError('The response could not be read. Try again.', response.status)
  return body as T
}
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'The request could not be completed. Try again.'
export function useRemote<T>(url: string) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ url: string; attempt: number; data?: T; error?: string; status?: number }>()
  useEffect(() => {
    const controller = new AbortController()
    fetch(url, { signal: controller.signal }).then(readResponse<T>).then(data => {
      if (!controller.signal.aborted) setResult({ url, attempt, data })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ url, attempt, error: errorMessage(error), status: error instanceof ApiError ? error.status : undefined })
    })
    return () => controller.abort()
  }, [url, attempt])
  return { ...(result?.url === url && result.attempt === attempt ? result : {}), retry: () => setAttempt(n => n + 1) }
}
