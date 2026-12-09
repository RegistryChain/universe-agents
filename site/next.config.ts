import type { NextConfig } from 'next'

// agentRules off: `next dev` otherwise writes an AGENTS.md into the site folder.
const nextConfig: NextConfig = {
  agentRules: false,
  poweredByHeader: false,
  // The pitch deck is one static file; /demo and /deck are the addresses people type.
  rewrites: async () => [
    { source: '/demo', destination: '/deck/index.html' },
    { source: '/deck', destination: '/deck/index.html' },
  ],
}

export default nextConfig
