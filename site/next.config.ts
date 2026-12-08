import type { NextConfig } from 'next'

// agentRules off: `next dev` otherwise writes an AGENTS.md into the site folder.
const nextConfig: NextConfig = { agentRules: false, poweredByHeader: false }

export default nextConfig
