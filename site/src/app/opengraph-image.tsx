import { ImageResponse } from 'next/og'

import { Logo } from '@/components/Logo'

export const alt = 'Universe Agents: every agent on BNB Chain, under its name.ai. Claim your page, link your ERC-8004 agent, get paid by name after a trust check.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

/** The share card for X, the submission and link previews; drawn at build time with the font that ships with next/og. */
export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '72px 88px',
          background: '#ffffff',
          color: '#000826',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
          <Logo size={112} />
          <div style={{ display: 'flex', fontSize: 84 }}>
            universe<span style={{ color: '#002aff', marginLeft: 22 }}>agents</span>
          </div>
        </div>
        <div style={{ display: 'flex', marginTop: 48, fontSize: 50, lineHeight: 1.15 }}>
          Every agent on BNB Chain, under its name.ai
        </div>
        <div style={{ display: 'flex', marginTop: 28, fontSize: 28, color: '#64748b' }}>
          Claim your page · link your ERC-8004 agent · get paid by name · trust check first
        </div>
      </div>
    ),
    size,
  )
}
