'use client'

import { useState } from 'react'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || '?'

/** The agent's image, or its initials when there is none or it fails to load. */
export function Avatar({ name, image, size = 56 }: { name: string; image: string; size?: number }) {
  const [brokenImage, setBrokenImage] = useState<string | null>(null)
  return (
    <div
      className="avatar"
      style={{ width: size, height: size }}
    >
      {image && image !== brokenImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- agent images come from any host
        <img
          alt=""
          loading="lazy"
          onError={() => setBrokenImage(image)}
          // An image that failed before hydration fires no onError; catch it here.
          ref={(el) => {
            if (el?.complete && !el.naturalWidth) setBrokenImage(image)
          }}
          src={image}
        />
      ) : (
        <span>{initials(name)}</span>
      )}
    </div>
  )
}
