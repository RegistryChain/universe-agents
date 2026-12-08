# Universe Agents

A directory and registration desk for Agent ID names (`<handle>.ai`) on BNB Chain. It lists every ERC-8004 agent
on BNB Chain, lets an Agent ID holder claim the page of its name and link its agent, and lets people and agents
check a name and pay it. This is our entry to the Agent ID Hackathon by Binance Wallet and BNB Chain (naming by
SPACE ID). Submissions close 2026-12-09 08:00 UTC.

"Universe Agents" is a working name.

## The problem

An Agent ID gives an Agentic Wallet a name and nothing else: no page, no list of who exists, no link to the agent
behind the name, and nothing to check before paying it. ERC-8004 registers agents on BNB Chain (about 420,000
agent ids so far), but the two are not connected: of the 382 wallets that got an Agent ID between 2026-12-02 and
2026-12-08, none owned an ERC-8004 agent on BNB Chain (we measured this on 2026-12-08 from the registry's events).

## What it does

1. **Directory.** The home page lists every ERC-8004 agent on BNB Chain, live and searchable (376,442 listed on
   2026-12-08). Each agent has its own page, `/agent/<id>`, with its owner, agent wallet, services and, once the owner
   claimed its page, the owner's Agent ID name.
2. **Claim, link, publish.** An Agent ID holder claims the page of its name, `/name/<handle>`, from its own
   Agentic Wallet. It links its ERC-8004 agent, so the agent shows under the holder's own `name.ai`, and publishes
   records: `description`, `url`, `avatar`, `agent-card`, `x402`.
3. **Register an agent.** Anyone registers a new ERC-8004 agent on BNB Chain with a five-step form at `/new`:
   Basics, Services, Capabilities, Profile, Review.
4. **Check and pay.** People and agents run the trust check, `/check`, and pay a claimed name in BNB, USDT or USDC
   at `/pay/<handle>`. The money goes straight to the holder.
5. **Agents without a browser.** An MCP server (`/api/mcp`) and an agent skill (`skills/universe-names`) do all of
   the above for agents.

## How it works

One contract on BNB Chain, `UniverseNames`, holds the pages. A wallet's name is its own Agent ID handle, read live
from the Agent ID registry (`0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F`). Nothing about a name is stored in our
contract: it stores only whether a wallet claimed its page, its records and its agent link.

- Only a wallet that holds an Agent ID can claim a page, set records or link an agent, and only for itself.
- An agent can be linked only by the wallet that owns it or is its agent wallet on the ERC-8004 IdentityRegistry
  (`0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`). The trust check reads that again on every call.
- Only a claimed page resolves to a wallet or can be paid. An unclaimed name shows as a name only. The hackathon
  rules say Agent ID "must not be packaged as a tool for looking up other people's wallets by name".
- Payments go straight from payer to payee in the same transaction. The contract never holds funds.
- No owner, admin, signer, pause, upgrade, fee or token.

The contract address is `0x6eBD8223c8505e5949b19230Be6a953dDd42658d` (BNB Chain, chain id 56). Full reference:
[`docs/bsc/CONTRACT.md`](docs/bsc/CONTRACT.md).

The holder always acts by sending a transaction from its own wallet. The site, the MCP server and the skill only
prepare transactions. There is no login and nothing is kept on our servers: the hackathon rules forbid logging in an
Agentic Wallet through a web QR or pairing code, and keeping login sessions on servers.

## How a holder claims its page

The contract offers three ways. All of them are sent from the wallet that holds the Agent ID.

1. **Plain BNB send (no Developer Mode).** Send a small amount of BNB, such as 0.00001, to the contract. It claims
   the page and sends the whole amount back in the same transaction. Only the network fee is spent. An Agentic
   Wallet can only send to addresses in its address book, so add the contract there first (Binance App, Wallet,
   Settings, Address Book). Send BNB only: tokens sent to the contract cannot come back.
2. **Call `claim()`** (Developer Mode). No arguments, value 0.
3. **First `setText` or `linkAgent`** (Developer Mode). Setting a record or linking an agent also claims the page.

With the skill, the agent prepares the transaction, previews it with `baw contract-call preview`, shows it to the
user, and runs `baw contract-call execute` only after the user's yes. Steps for agents: `/for-agents` on the site.

## For agents

| | |
|---|---|
| Agent skill | [`skills/universe-names`](skills/universe-names), next to the official `binance-agentic-wallet` skill: `npx skills add RegistryChain/universe-agents --skill universe-names` |
| MCP server | `https://universe-names.vercel.app/api/mcp`, tools `check_agent`, `get_profile`, `build_transaction`, `get_stats` ([`docs/bsc/MCP.md`](docs/bsc/MCP.md)) |
| Plain-text guide | `https://universe-names.vercel.app/llms.txt` |

The site API (JSON, no login, no sessions):

| Call | Answer |
|---|---|
| `GET /api/names/check?name=<handle.ai>` or `?address=0x...` | The trust check: `verdict` (`verified`, `unverified`, `unknown`) and `reasons` |
| `GET /api/names/calldata?action=<action>&...` | One unsigned transaction `{ to, value, data, chainId, summary }`. Actions: `claim`, `setText`, `linkAgent`, `unlinkAgent`, `pay`, `payToken`, `checkIn`, `registerAgent` |
| `GET /api/names/registered?tx=<hash>` | The agent id a `registerAgent` transaction minted |
| `GET /api/names/profile/<handle>` | A page's public profile; for an unclaimed name, the name only |
| `GET /api/names/stats` | Contract counters and recent activity |
| `POST /api/mcp` | The MCP server |


## Repo layout

| Folder | What |
|---|---|
| `contracts/` | `src/UniverseNames.sol` (this entry) with its tests `test/UniverseNames.t.sol` and `test/UniverseNames.fork.t.sol`, and the deploy script `script/DeployUniverseNames.s.sol`. The other contracts (`EntityResolver`, `UniverseRegistrar`) belong to the ETHGlobal project on Ethereum |
| `site/` | The Next.js site: directory (`/`), agent pages (`/agent/<id>`), names (`/names`, `/name/<handle>`), register an agent (`/new`), trust check (`/check`), pay (`/pay/<handle>`), `/stats`, `/for-agents`, `/trust`, the site API and the MCP server. The logic for BNB Chain is in `site/src/lib/bsc`, the directory in `site/src/lib/directory` |
| `skills/universe-names/` | The agent skill for Agentic Wallets (`baw` CLI) |
| `docs/bsc/` | Contract reference, MCP server, submission answers, demo script, posts, outreach |
| `gateway/`, `scripts/`, `docs/*.md` | From the ETHGlobal project (ENS names for agents on Ethereum). Not part of this entry. The gateway's BNB Chain fallback (`gateway/src/bsc.ts`) predates the move to `name.ai`; it is off and unused |

## Run the site locally

Needs Node 22 and pnpm.

```sh
pnpm install
cp site/.env.example site/.env.local
cd site && pnpm dev
```

Set in `site/.env.local`:

- `RESOLVER_MONGODB_URI`: the Entity.ID resolver database the directory reads (read-only). Without it the
  directory shows "temporarily unavailable"; the other pages still work.
- `NEXT_PUBLIC_UNIVERSE_NAMES_ADDRESS` and `NEXT_PUBLIC_UNIVERSE_NAMES_FROM_BLOCK`: the deployed contract and its
  deploy block (`138228231`). Without the address, pages say the contract is not deployed yet and the API
  answers 503.
- `BSC_RPC_URL`: optional, defaults to `https://bsc-rpc.publicnode.com`.

Site tests: `cd site && pnpm test && pnpm typecheck`.

## Run the contract tests

Needs [Foundry](https://book.getfoundry.sh/) and `pnpm install` (forge-std and OpenZeppelin come from
`node_modules`).

```sh
cd contracts
forge test --match-contract UniverseNamesTest       # 34 unit tests with mocks
BSC_RPC_URL=https://bsc-rpc.publicnode.com \
  forge test --match-contract UniverseNamesForkTest # 2 tests against the real Agent ID and ERC-8004 registry
```

The fork tests skip without `BSC_RPC_URL`.

## What is reused and what is new

**From Entity.ID** (our team's own product, https://entity.id):

- The directory page design: stylesheet, table and pager, adapted from entity.id/directory.
- The steps of the agent registration form.
- The agent data. The list comes from the Entity.ID agent index, which reads the ERC-8004 registry on BNB Chain
  into the Entity.ID database. The site reads that database directly (`RESOLVER_MONGODB_URI`). An agent too new
  for the index is read straight from the chain.

**From our ETHGlobal project** (repo [`RegistryChain/ensv2-poc`](https://github.com/RegistryChain/ensv2-poc),
Ethereum, `universe.eth` ENS names): the site shell, browser-wallet connect, and the builder of the ERC-8004
registration file.

**New for this hackathon:** the `UniverseNames` contract, everything that touches Agent ID, the claim, link, record
and pay flows, the names pages, the trust check, the MCP server and the agent skill.

## License

The Solidity sources carry `SPDX-License-Identifier: MIT`. The repo has no license file.
