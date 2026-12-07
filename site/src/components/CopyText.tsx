'use client'

import { useState } from 'react'

/** Text to paste somewhere else, with a Copy button. */
export function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="copy-block">
      <pre>{text}</pre>
      <button
        className="btn btn-ghost"
        onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}
        type="button"
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}
