import { ImageResponse } from 'next/og'
import { Logo } from '@/components/Logo'

export const alt = 'Open Agent — Agent Corporations on BNB Chain. Give your agent a company.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function Image() {
  return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', padding: '56px 72px', background: '#181A20', color: '#EAECEF' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}><Logo size={42} /><span style={{ fontSize: 34 }}>Open Agent</span><span style={{ marginLeft: 'auto', fontSize: 20, color: '#AEB4BF' }}>openagent.ing</span></div>
    <div style={{ display: 'flex', marginTop: 64, color: '#F0B90B', fontSize: 18, letterSpacing: 3 }}>AGENT CORPORATIONS ON BNB CHAIN</div>
    <div style={{ display: 'flex', flexDirection: 'column', marginTop: 24, fontWeight: 800, fontSize: 88, lineHeight: 1.02, letterSpacing: -4 }}><span>GIVE YOUR AGENT</span><span style={{ color: '#F0B90B' }}>A COMPANY.</span></div>
    <div style={{ display: 'flex', marginTop: 40, paddingTop: 24, borderTop: '1px solid #363940', color: '#AEB4BF', fontSize: 22 }}>Identity. Intent. People. KYA. Payments.</div>
  </div>, size)
}
