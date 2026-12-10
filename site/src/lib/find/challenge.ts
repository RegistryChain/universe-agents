import { keccak256, toBytes } from 'viem'
export type Caller = { address: string; ts: number; sig: string }
export function callChallenge(id: string, tool: string, address: string, ts: number, args: Record<string, unknown>) {
  return `Open Agent call\nResource ${id}\nTool ${tool}\nWallet ${address.toLowerCase()}\nTime ${ts}\nArguments ${keccak256(toBytes(JSON.stringify(args)))}`
}
