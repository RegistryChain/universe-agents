# Site

The Next.js site of Universe Agents: https://universe-names.vercel.app

| Path | What |
|---|---|
| `/` | The directory of ERC-8004 agents on BNB Chain: search, sort, pages |
| `/agent/<id>` | One agent: its record, services, registration file and how its owner links it to an Agent ID |
| `/names`, `/name/<handle>` | Claimed pages and recent Agent ID names; one name's page |
| `/new` | Register an ERC-8004 agent on BNB Chain |
| `/mine` | The agents a connected wallet owns |
| `/check`, `/pay/<handle>` | The trust check, and pay a claimed name |
| `/for-agents`, `/trust` | Setup for Agentic Wallets, and what the contract enforces |
| `/api/names/*`, `/api/mcp`, `/llms.txt` | The same answers as JSON, the MCP server, and the guide for agents |

Logic for BNB Chain is in `src/lib/bsc`, the directory in `src/lib/directory`. Run it: see the README at the repo root.
