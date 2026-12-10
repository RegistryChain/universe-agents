import { expect, it } from 'vitest'
import { listTools } from './mcpClient'
it.skipIf(process.env.FIND_LIVE_TEST !== '1')('probes the public Open Agent MCP endpoint', async () => {
  const tools = await listTools('https://openagent.ing/api/mcp')
  expect(tools.length).toBeGreaterThan(0)
  expect(tools.some((t) => t.name === 'check_agent')).toBe(true)
}, 15_000)
