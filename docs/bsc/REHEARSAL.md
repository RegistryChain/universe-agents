# Local rehearsal: the whole product on a local chain

2026-12-07, 06:10 to 06:25 UTC. The contract is not on BNB Chain yet (the deployer is unfunded), so this run proves
the product end to end on a local chain with chain id 56: contract, site API, skill decoder, MCP server and pages.
Every transaction was built by the site API (or the skill's `approve-data.mjs` for the approve), decoded with
`node skills/universe-names/scripts/approve-data.mjs --decode <data>`, and sent with `cast send`, the way an
Agentic Wallet would after `baw contract-call preview`.

**Result: every step passed. No bug found, no code changed.** Two things to know before deploy day are under
[Findings](#findings).

## Setup

| What | Value |
|---|---|
| Chain | `anvil --chain-id 56` (Foundry 1.8.5), no fork, `127.0.0.1:18545` |
| Agent ID `0x60b9…022f` | `MockAgentId` from `contracts/test/UniverseNames.t.sol` (`balanceOf`, `mint`) |
| IdentityRegistry `0x8004…a432` | `RehearsalIdentity`, written for this run: [`contracts/test/RehearsalIdentity.sol`](../../contracts/test/RehearsalIdentity.sol). The test mock `MockIdentity` has no `register` or `tokenURI`. It has `register(string)` with the real `Registered(uint256 indexed agentId, string agentURI, address indexed owner)` event, `ownerOf`, `getAgentWallet` (the owner) and `tokenURI`; ids start at 0 like the reference registry |
| USDT `0x55d3…7955`, USDC `0x8AC7…580d` | `MockToken` (ERC-20) from the test file |
| Holder A (Agent ID) | anvil account 1, `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |
| Holder B (Agent ID, 100 USDT) | anvil account 2, `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` |
| C (no Agent ID) | anvil account 3, `0x90F79bf6EB2c4f870365E785982E1f101E93b906` |
| Deployer | anvil account 0 |
| SIGNER | a fresh key from `cast wallet new`, `0xa89188709eC9C938D7926e9e5c2d3e6C4D6FdFaf`, used only for this run and thrown away |
| UniverseNames | `0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9`, deploy tx `0x2d9524b1b4a727c66c4238e63e2046940092307870db1d5b69da6709351130ca`, block 4, 2,145,974 gas |
| Label | `luna-rehearsal` (free on the gateway's reserved list, not an agent name on Ethereum, `getExpiry` 0 on the Ethereum subregistry) |

How it was set up:

1. Mock runtime code put at the real addresses with `cast rpc anvil_setCode <address> <deployedBytecode>` (from
   `forge build`). Mints: Agent ID to A (`0x61fa6b74…472c`) and B (`0x431ea431…5e4f`), 100 USDT to B (`0x0413f32a…6fa6`).
2. Deployed with the real deploy script, `forge script script/DeployUniverseNames.s.sol` (`CLAIM_SIGNER` = the local
   signer, `AGENT_ID` and `IDENTITY_REGISTRY` left at their BNB Chain defaults). Its chain-56 checks and "has code"
   checks passed. `FOUNDRY_BROADCAST` and `FOUNDRY_CACHE_PATH` pointed outside the repo, so no chain-56 run record was
   written to `contracts/broadcast/`.
3. Site: `cd site && pnpm build` with `NEXT_PUBLIC_UNIVERSE_NAMES_ADDRESS=0xCf7E…0Fc9`,
   `NEXT_PUBLIC_UNIVERSE_NAMES_FROM_BLOCK=0`, `BSC_RPC_URL=http://127.0.0.1:18545` and `CLAIM_SIGNER_KEY`, then
   `next start -p 13456` with the same values. `AGENTS_API_URL` stayed the live gateway and the permit route read
   Ethereum through publicnode: both answered every time, nothing blocked.
4. Afterwards both processes were stopped by PID and `site/.next` was rebuilt without these values.

A first pass on the same setup was thrown away after a stray `release()` from A during tool checks; the chain and site
were restarted from scratch, and everything below is the clean second run.

## Steps

### a. Permit and claim: pass

| # | Call | Result |
|---|---|---|
| a1 | `POST /api/names/permit {label, holder: C}` | **403** "0x90F7…b906 does not hold an Agent ID" |
| a2 | `GET /api/names/calldata?action=claim&label=luna-rehearsal&holder=C` | **403**, same message |
| a3 | `POST /api/names/permit {label, holder: A}` | **200** `{ label, holder, deadline (now + 30 min), signature, contract, chainId: 56 }` |
| a4 | `calldata?action=claim&label=luna-rehearsal&holder=A` | **200**, `to` = UniverseNames, `value` 0. Decoder: `claim`, label `luna-rehearsal`, deadline, 65-byte signature |
| a5 | A sends it | tx `0xba1d90dc336f47360137ac7317c372a3de392d40316dde5aa1d75dc377e70f5c`, block 5, 152,684 gas. `labelOf(A)` = `luna-rehearsal`, `names()` = 1 |
| a6 | `calldata?action=claim&label=luna-rehearsal&holder=A` again | **409** "luna-rehearsal.universe.eth is already claimed on BNB Chain" |
| a7 | `calldata?action=claim&label=luna-second&holder=A` | **200** (see [Findings](#findings)). Decoder: `claim`, label `luna-second` |
| a8 | A sends it | refused on chain: **`AlreadyNamed("luna-rehearsal")`**, nothing sent |

### b. Text records: pass

| # | Call | Result |
|---|---|---|
| b1 | `calldata?action=setText&key=description&value=Local rehearsal agent for universe.eth on BNB Chain` | **200**. Decoder: `setText`, key `description`, the same value |
| b2 | A sends it | tx `0xa62235b9422c4ea15bd43dadd2e647188d99ff9ea76fb121b790ad3ff5f38b8f`, block 6 |
| b3 | `calldata?action=setText&key=url&value=https://luna-rehearsal.example.com` | **200**. Decoder: `setText`, key `url`, the same value |
| b4 | A sends it | tx `0xc628c9f59cf659bcb320af35f7611d82d2a183bd30ffbf9559ca6579f630cc25`, block 7. `text(A, …)` reads both back |

### c. Register an ERC-8004 agent and link it: pass

| # | Call | Result |
|---|---|---|
| c1 | `calldata?action=registerAgent&holder=A&name=Luna Rehearsal&description=Local rehearsal agent&url=https://luna-rehearsal.example.com` | **200**, `to` = IdentityRegistry `0x8004…a432`, `value` 0, summary says the file names `luna-rehearsal.universe.eth`. Decoder: `registerAgent`, the `data:application/json;base64,` URI and the decoded file with exactly the nine keys (`services`: web = the url, ENS = `luna-rehearsal.universe.eth`; `registrations: []`, `supportedTrusts: []`, `active: true`, `x402support: false`) |
| c2 | A sends it | tx `0xb110daeb88dabf563935119bc8ca0d7a22bd498daf7c07d98ddc9a80dc469b75`, block 8, 458,080 gas |
| c3 | `GET /api/names/registered?tx=0xb110…9b75` | **200** `{ "agentId": "0", "owner": A }` |
| c3b | `registered?tx=0x1234` | **400** "tx must be a transaction hash" |
| c3c | `registered?tx=<b2, a setText>` | **404** "that transaction registered no ERC-8004 agent on BNB Chain" |
| c4 | `calldata?action=linkAgent&agentId=0` | **200**. Decoder: `linkAgent`, agentId `0` |
| c5 | A sends it | tx `0x9cf5a5b266c13a196a60084926f8447313851ae8849465a59fa448bd866659e0`, block 9. `check(A)` = holder, `luna-rehearsal`, linked, agent 0, still controlled, checked in |

### d. Payments: pass

| # | Call | Result |
|---|---|---|
| d1 | `calldata?action=pay&label=luna-rehearsal&amount=0.01&memo=rehearsal invoice 1` | **200**, `value` 10000000000000000. Decoder: `pay`, label `luna-rehearsal`, memo `rehearsal invoice 1` |
| d2 | B sends it | tx `0x23fd8639e54110d856820fcad3e13c299a47179b232fedc0a2223e44bcac24f5`, block 10. A's balance +0.01 BNB exactly, contract balance 0 |
| d3 | `node approve-data.mjs 0xCf7E…0Fc9 1.5` | `approve(0xCf7E…0Fc9, 1500000000000000000)` (checked with `cast decode-calldata`) |
| d4 | B sends it to USDT | tx `0xa64e659258c238bc4152686f96fab3b4f508065145eed6dbc9d0cfac7e342797`, block 11. Allowance 1.5 USDT |
| d5 | `calldata?action=payToken&token=USDT&label=luna-rehearsal&amount=1.5&memo=rehearsal invoice 2` | **200**, summary says approve exactly 1.5 USDT first. Decoder: `payToken`, token USDT, label, amount `1.5`, memo |
| d6 | B sends it | tx `0x5fbc7c30fafa03ee0a1bb8814a9fefeae06c5a6dcb399198084951bfd5206de4`, block 12. A has 1.5 USDT, B 98.5, allowance left 0 |
| d7 | `calldata?action=pay&label=luna-rehearsal&amount=0.01&memo=self`, sent by A | API **200** (it does not know the sender); decoder `pay`; on chain refused: **`SelfPayment`** |
| d8 | `calldata?action=payToken&token=<another ERC-20>&…` | **400** "token must be USDT (…) or USDC (…) on BNB Chain". The same call built with `cast calldata` and sent by B after an exact approve: refused on chain, **`UnsupportedToken(0xDc64…F6C9)`** |

`payments()` = 2 after this step.

### e. Check-in by plain send: pass

| # | Call | Result |
|---|---|---|
| e1 | C sends 0.0001 BNB to UniverseNames, no data | tx `0x8f4a73e9c039ae6af429127b8e8a0bbc79cd86c4764623bf109d7f54f18b86fc`, block 16. C's balance fell by exactly the gas fee (62,278 gas), so the 0.0001 came back; contract balance 0; `CheckedIn` emitted; `checkIns` 1 → 2 |
| e2 | The same again | tx `0x6de9e56c262fe4059fc668a13b6c3471e4bb90cd337d948bd2e22b2ede373b78`, block 17. Refunded again; `checkIns` stays 2 (counted once) |

### f. Trust check, profile, stats: pass

| # | Call | Result |
|---|---|---|
| f1 | `GET /api/names/check?name=luna-rehearsal` | **200** `verdict: "verified"`, holds an Agent ID, `agentLinked: true`, `agentId: "0"`, `agentStillControlled: true`, `checkedIn: true`, `paymentsReceived: 2`, `distinctPayers: 1`, `distinctHolderPayers: 1`, `firstSeen: 5` |
| f2 | `check?address=A` | **200**, the same facts |
| f3 | `check?name=foo.ai` | **400** "Agent ID names are not looked up" |
| extra | `check?address=C` / `check?name=luna-second` / `check?name=LUNA-REHEARSAL.universe.eth` | `unknown` (checked in, no Agent ID, no name) / `unknown`, "not claimed" / `verified` (case and suffix folded) |
| f4 | `GET /api/names/profile/luna-rehearsal` | **200**: holder A, verified, checked in, `text.description` and `text.url` as set, `agent: { id: "0", stillControlled: true, tokenURI: data:…, registration: <the nine-key file>, untrusted: true }`, receipts 2 / 1 / 1. `profile/luna-second`: **404** |
| f5 | `GET /api/names/stats` | **200** `names: 1, checkIns: 2, payments: 2, holders: 2` (A and B; C's check-in holds no Agent ID), `recent` lists the 8 events newest first with labels |

### g. MCP server: pass

| # | Call | Result |
|---|---|---|
| g1 | `initialize` (2025-06-18) | **200**, protocol 2025-06-18, `serverInfo.name` `universe-names`, instructions. `notifications/initialized`: **202**, no body |
| g2 | `tools/list` | `check_agent`, `get_profile`, `build_transaction`, `get_stats` |
| g3 | `tools/call check_agent {name: luna-rehearsal}` | the same result as f1, as text and `structuredContent`. With `foo.ai`: `isError: true`, "Agent ID names are not looked up" |
| g4 | `tools/call build_transaction {action: pay, label, amount: 0.02, memo: via mcp}` | `to` UniverseNames, `value` 20000000000000000. Decoder: `pay`, `luna-rehearsal`, memo `via mcp` (not sent) |
| extra | batch of `get_profile` + `get_stats`; `GET /api/mcp` | both answered; **405** |

### h. Pages with live data: pass

All five pages answered **200** and showed the chain data (text checked in the HTML, then screenshots with
`google-chrome --headless=new --no-sandbox --window-size=1280,<height>`):

| Page | Shows | Screenshot |
|---|---|---|
| `/` | live counters: names 1, Agent ID holders 2, check-ins 2, payments 2 | [home.png](rehearsal/home.png) |
| `/check?q=luna-rehearsal` | Verified card with the five reasons, Profile and Pay buttons | [check.png](rehearsal/check.png) |
| `/name/luna-rehearsal` | Verified badge, description, wallet, checked in, 2 payments from 1 wallet, website, agent #0 card from its registration file | [name.png](rehearsal/name.png) |
| `/pay/luna-rehearsal?amount=1&token=USDT&memo=x` | check card, "payment request filled in the form" notice, currency USDT, amount 1, memo x, "Connect wallet to pay" (never submits) | [pay.png](rehearsal/pay.png) |
| `/stats` | the four counters and the 8 recent events with block numbers and labels | [stats.png](rehearsal/stats.png) |

`/pay/luna-rehearsal?…&memo=bob.ai` refuses with "Agent ID names are not looked up", and
`calldata?action=pay&…&memo=bob.ai` answers **400**, as the spec says.

![home](rehearsal/home.png)
![check](rehearsal/check.png)
![name](rehearsal/name.png)
![pay](rehearsal/pay.png)
![stats](rehearsal/stats.png)

## Findings

No integration bug, so no fix. Things noticed:

1. **Fund the deployer with at least 0.0002 BNB, not 0.00015.** The deploy used 2,145,974 gas here (CONTRACT.md says
   2,080,544). `forge script` sets the gas limit to 1.3 times its estimate, 2,789,766, and the node wants
   gas limit x gas price up front: 0.000139 BNB at 0.05 gwei, more than 0.00015 BNB as soon as the gas price passes
   about 0.054 gwei. Only about 0.000107 BNB is actually spent.
2. **A permit is signed for a wallet that already has a name** (a7): the claim then reverts with `AlreadyNamed`. The
   spec's permit checks do not include this and the contract enforces it, so nothing is at risk; the wallet only sees
   a reverting preview. If wanted: answer 409 in `permit` when `labelOf(holder)` is not empty.
3. `pay` calldata is built for any sender, so a wallet paying its own name gets calldata that reverts with
   `SelfPayment` (d7). Expected: the API does not know who will send it.
4. A fresh registry hands out agent id 0; it went through `registered`, `linkAgent`, check, profile and pages without
   trouble. Ids on BNB Chain are already in the hundreds of thousands.

## Files

- `contracts/test/RehearsalIdentity.sol`: the rehearsal-only IdentityRegistry stand-in (compiled by `forge test`, used
  by no test). `forge test`: 96 passed, 1 skipped (the fork test without `BSC_RPC_URL`).
- `docs/bsc/rehearsal/*.png`: the five screenshots, 160 to 280 KB each.
