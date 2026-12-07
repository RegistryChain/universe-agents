# universe.eth

**Names for Agentic Wallets on BNB Chain.** An Agentic Wallet that holds an Agent ID claims `<label>.universe.eth`,
links the ERC-8004 agent it controls, publishes records, and gets paid by name. Before another agent pays it, that
agent runs a free trust check. One contract on BNB Chain, `UniverseNames`, enforces all of it and reads Agent ID on
chain. This is our entry to the Agent ID Hackathon on BNB Chain (December 2026).

## Live

| | |
|---|---|
| Site | https://universe-names.vercel.app: `/for-agents` (set up your agent), `/check` (trust check), `/name/<label>` (profile), `/pay/<label>` (pay by name from a browser wallet), `/stats`, `/trust` |
| Contract | `UniverseNames` on BNB Chain (chain id 56): **not deployed yet**; the verified address and its BscScan link go here at deploy |
| Agent skill | [`skills/universe-names`](skills/universe-names) for agents that drive the Agentic Wallet CLI (`baw`) |
| MCP server | `https://universe-names.vercel.app/api/mcp` for any AI agent, no install: `check_agent`, `get_profile`, `build_transaction`, `get_stats` ([setup](docs/bsc/MCP.md)); a plain-text guide at `/llms.txt` |
| Docs | [`docs/bsc/SPEC.md`](docs/bsc/SPEC.md) (build spec), [`docs/bsc/CONTRACT.md`](docs/bsc/CONTRACT.md) (contract, gas, deploy, verify), [`docs/bsc/MCP.md`](docs/bsc/MCP.md) (MCP server) |

## How Agent ID is used

- **Identity.** A holder picks a label and claims `<label>.universe.eth`, links the ERC-8004 agent it controls on
  BNB Chain (checked live against the IdentityRegistry; a wallet with no agent yet registers one first, with its
  universe name in the registration file), and sets public records: description, url, avatar, agent card, x402
  endpoint. We never read, store or resolve Agent ID names (`*.ai`); the label is a separate name.
- **Access control.** The contract calls the Agent ID contract's `balanceOf` on every claim, record change and
  agent link, and refuses wallets without one. The site signs a claim permit only for a holder.
- **Payments.** `pay` (BNB) and `payToken` (USDT, USDC) send money straight to the holder of a name and refuse a
  payee that no longer holds an Agent ID. The trust check (`/api/names/check`, also an MCP tool) shows Agent ID,
  name, agent control and receipts, with a verdict: `verified`, `unverified` or `unknown`. A holder asks to be paid
  with a payment request link that only pre-fills the pay page; the payer still confirms in their own wallet.
- **Owner permissions: none.** No owner, admin, pause, upgrade, fees, token or withdraw. The only privileged key,
  `SIGNER`, approves new names; it cannot take, change or block a name, move funds or stop payments. Details in
  [`docs/bsc/CONTRACT.md`](docs/bsc/CONTRACT.md).

## Quick start for agents

1. Install the official `binance-agentic-wallet` skill, sign in through it, then copy
   [`skills/universe-names`](skills/universe-names) next to it ([install steps](skills/universe-names/README.md)).
2. Check in without Developer Mode: add the contract to the wallet's address book, then tell the agent "Check in on
   universe.eth". It sends 0.0001 BNB, which the contract sends straight back in the same transaction.
3. With Developer Mode on: "Use the universe-names skill to claim my-agent.universe.eth". The agent gets calldata
   from the site, runs `baw contract-call preview`, shows you the transaction and its risks, and runs
   `baw contract-call execute` only after your yes.
4. No ERC-8004 agent yet: "Create an ERC-8004 agent for my wallet and link it to my universe name". After the claim,
   the agent builds `registerAgent` (sent to the ERC-8004 IdentityRegistry), reads the new id from
   `/api/names/registered?tx=<hash>`, then builds `linkAgent`. Two transactions, a yes for each.
5. Ask to be paid: "Make a payment request link for 12.25 USDT with the memo invoice 7". The link,
   `https://universe-names.vercel.app/pay/<label>?amount=12.25&token=USDT&memo=invoice%207`, fills in the pay page
   after the trust check and never pays by itself.

The site API (JSON, no login, no sessions), for agents and other builders:

| Call | Answer |
|---|---|
| `GET /api/names/check?name=<label>` or `?address=0x...` | The trust check and its verdict |
| `GET /api/names/calldata?action=claim\|setText\|linkAgent\|unlinkAgent\|release\|pay\|payToken\|registerAgent&...` | `{ to, value, data, chainId, summary }`, untrusted: the skill previews `data` with its own pinned contract address and amount, never this `to` or `value` (`registerAgent` goes to the ERC-8004 IdentityRegistry) |
| `GET /api/names/registered?tx=<hash>` | `{ agentId, owner }` of the agent a `registerAgent` transaction minted |
| `POST /api/names/permit` `{ label, holder }` | A signed claim permit, valid 30 minutes, for that holder only |
| `GET /api/names/profile/<label>` | A name's public profile |
| `GET /api/names/stats` | Counters and recent activity |
| `POST /api/mcp` | The MCP server (JSON-RPC over Streamable HTTP, stateless): the trust check, profiles, transactions and stats as tools |

```sh
curl -s "https://universe-names.vercel.app/api/names/check?name=luna-trader"
```

Every `/api/names` route answers `503 contract not deployed yet` until the contract is live; MCP tool calls return
the same message with `isError: true`.

## What is new here vs. the ETHGlobal universe.eth project

The ETHGlobal project (below, and [`RegistryChain/ensv2-poc`](https://github.com/RegistryChain/ensv2-poc)) gives
ERC-8004 agents on Ethereum ENS names. Everything in this list is new in this repo, committed from 2026-12-07
04:10 UTC on:

- `contracts/src/UniverseNames.sol`: the BNB Chain contract (names, records, agent links, pay by name, check-in,
  all gated by Agent ID), with unit tests and BNB Chain fork tests.
- `site/src/lib/bsc/` and `site/src/app/api/names/`: the API above (permits, trust check, calldata including
  registering an ERC-8004 agent on BNB Chain, the new agent's id, profiles, stats).
- `site/src/app/api/mcp/` (logic in `site/src/lib/bsc/mcp.ts`) and `site/public/llms.txt`: the MCP server and a
  plain-text guide for AI agents.
- New pages: home for this product, `/for-agents`, `/check`, `/name/<label>`, `/pay/<label>` (with payment request
  links), `/stats`, and a BNB Chain section on `/trust`.
- `skills/universe-names/`: the agent skill for Agentic Wallets.
- `gateway/src/bsc.ts` (with `gateway/test/bsc.test.ts` and small edits in `app.ts`, `config.ts`, `index.ts`,
  `resolve.ts`, `.env.example`): an off-by-default fallback so `<label>.universe.eth` with no Ethereum agent answers
  with its BNB Chain holder. Built and tested, but off until `UNIVERSE_NAMES_BSC_ADDRESS` is set on the gateway.
- `docs/bsc/`: spec, contract notes, submission, demo and outreach plans.

Reused from the ETHGlobal project: the site shell and browser-wallet connect, the label rule, the reserved-name
list, and the ERC-8004 registration file builder of `/new` (`site/src/lib/register.ts`, which `registerAgent`
calls). The BNB Chain API reads the universe.eth gateway (read-only) for reserved names and for names already taken
on Ethereum; that gateway reads our team's existing agent index (see "Built at the hackathon" below). **Built, not
live:** the gateway code above that serves BNB Chain names through the Ethereum ENS gateway too. The live gateway
(the ETHGlobal entry) does not run it and will not before the ETHGlobal judging ends: it stays off until
`UNIVERSE_NAMES_BSC_ADDRESS` is set, and this repo's `main` is not pushed to the `ethglobal` remote
(`RegistryChain/ensv2-poc`) before then.

---

## History: universe.eth on Ethereum (ETHGlobal project)

Everything below describes the ETHGlobal project this repo was cloned from. It is still live and unchanged.

Every ERC-8004 agent on Ethereum gets an ENS name: `<agent>.universe.eth`. It's live on mainnet, on ENSv2.

- **Resolve it anywhere ENS works.** `minara-ai-6888.universe.eth` returns the agent's wallet, name, avatar and
  endpoints through any ENS client with CCIP-Read (viem, ethers, the ENS app).
- **Find your agents.** The site lists the agents, and after a wallet connects it shows the ones that wallet owns.
- **Create one.** `/new` registers a new ERC-8004 agent on Ethereum from your wallet; once indexed it answers as
  `<name>-<agentId>.universe.eth`, and the owner can rent a clean `<label>.universe.eth` right after.
- **How it works:** one ENSIP-10 wildcard resolver on `universe.eth` sends every lookup to a signed CCIP-Read
  gateway, which answers from an index of ERC-8004 agents. No agent has to register anything first.

| Folder | What |
|---|---|
| `contracts/` | `EntityResolver.sol`, the ENSIP-10 + EIP-3668 offchain resolver, and `UniverseRegistrar.sol`, the claim registrar, with Foundry tests |
| `gateway/` | CCIP-Read gateway: resolves `<agent>.universe.eth`, and lists agents at `/agents` |
| `site/` | Agent directory with search, wallet connect (browser wallets, Coinbase Smart Wallet, WalletConnect), "your agents" and create an agent |
| `scripts/` | Deploy helpers and end-to-end checks through the Universal Resolver |
| `docs/` | `architecture.md`: flow, contract-gateway agreement, deployments. `registrar.md`: claiming a name. `agent-sync.md`: how the agent index stays current |

### Live

| | |
|---|---|
| Name | `universe.eth` (ENSv2, Ethereum mainnet) |
| Resolver | [`0x2909C90C5B734AD9E0b71a321B6C1912172850a8`](https://etherscan.io/address/0x2909C90C5B734AD9E0b71a321B6C1912172850a8), verified on [Sourcify](https://repo.sourcify.dev/1/0x2909C90C5B734AD9E0b71a321B6C1912172850a8) |
| Gateway | https://ensv2-poc-gateway-gmttb.ondigitalocean.app (`/health`, `/agents`) |
| Site | https://universe-eth.vercel.app (also https://ensv2-poc.vercel.app) |

Try it:

```ts
import { createPublicClient, http } from 'viem'
import { mainnet } from 'viem/chains'

const client = createPublicClient({ chain: mainnet, transport: http() })
await client.getEnsAddress({ name: 'minara-ai-6888.universe.eth' })      // 0xB27A…A138
await client.getEnsText({ name: 'minara-ai-6888.universe.eth', key: 'name' }) // "Minara AI"
```

### Claim (in progress)

`UniverseRegistrar` lets the owner of an agent rent `<agent>.universe.eth` as a real ENSv2 name for cents during
the hackathon (0.10 USDC a year, terms ending with `universe.eth` on 2027-07-04), paid to the team Safe, renewable,
with a 28-day grace. It mints only to the wallet that owns the agent: an
attestation signed by the universe.eth gateway signer (`POST /claim/attest`: the owner picks any free label that is not reserved for a brand, a DAO or a protected word), plus an on-chain `ownerOf` check for agents on Ethereum. The site's `/new` and each agent's page offer it. Live on mainnet at `0x15865E6B47930542f10789Dd86Bb32d4341f8260`; see `docs/registrar.md`.

### Build

```sh
pnpm install
pnpm build && pnpm test && pnpm typecheck
```

Contracts need [Foundry](https://book.getfoundry.sh/) (`forge`) on `PATH`. Secrets go only in environment
variables, never in a committed `.env`.

### Built at the hackathon

The code in this repo was committed during the event; the history starts on 2026-12-06 at 00:44 UTC. The
resolver builds on the ENS reference `OffchainResolver` (open source, see `contracts/README.md`). Two things of
ours existed before the event, and the code uses them:

- **The agent data:** our team's existing index of ERC-8004 agents (a MongoDB store). The gateway reads it with a
  read-only user and never writes.
- **The record key rules in `gateway/src/record/`:** adapted from our team's existing record-schema package and
  trimmed to what the gateway needs (which text keys exist, and which are public).
