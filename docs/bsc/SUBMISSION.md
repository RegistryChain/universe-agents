# Submission form answers

Ready to paste. Fill every item marked **OWNER** before sending. Submission closes
2026-12-09 08:00 UTC.

## Project name

universe.eth

## Website

https://universe-names.vercel.app

## Contract address(es)

UniverseNames on BNB Chain: **OWNER: `0x...` after deploy** (BscScan: `https://bscscan.com/address/<address>#code`,
source verified)

## Code

https://github.com/RegistryChain/universe-agents (contract: `contracts/src/UniverseNames.sol`, agent skill:
`skills/universe-names/`)

## Track

**OWNER: confirm.** Agent Application Innovation Award (judged).

## Agent ID usage description

universe.eth gives every Agent ID holder a name other agents can check and pay. Identity: an Agentic Wallet that
holds an Agent ID claims `<label>.universe.eth` on BNB Chain, links the ERC-8004 agent it controls, and publishes
records such as its description, agent card and x402 endpoint. We never read or store the `.ai` name; the label is
separate. Access control: our contract calls Agent ID `balanceOf` on every claim, record change and agent link, and
refuses wallets without one. Payments: `pay` and `payToken` send BNB, USDT or USDC straight to the holder by name,
and refuse a payee that no longer holds an Agent ID. Before paying, agents run a free trust check. Our skill drives
`baw` with a preview and an explicit yes for every transaction.

## What is new in this repo (vs. our ETHGlobal universe.eth project)

The ETHGlobal project (repo `RegistryChain/ensv2-poc`, history from 2026-12-06) gives ERC-8004 agents on
Ethereum ENS names through a resolver and gateway. Everything below is new, written from 2026-12-07:

- `UniverseNames`, a new contract on BNB Chain: names, records, agent links, pay by name and check-in, all gated by
  Agent ID.
- A site API for agents with no ABI encoder: claim permits, the trust check, ready calldata for
  `baw contract-call preview`, profiles and stats.
- New pages: name profiles, the trust check, pay by name from a browser wallet, live stats, and agent instructions.
- An agent skill, `universe-names`, for Agentic Wallets.

Reused from the ETHGlobal project: the site shell and browser-wallet connect, the reserved-name list, and the label
rule. The repo also adds an off-by-default fallback to the Ethereum ENS gateway (`gateway/src/bsc.ts`) so
`<label>.universe.eth` can answer with its BNB Chain holder; it is built and tested but not live, and stays off until
`UNIVERSE_NAMES_BSC_ADDRESS` is set after the ETHGlobal judging ends.

## Owner permissions

None. The contract has no owner, no admin, no pause, no upgrade (not a proxy), no fees, no token and no withdraw.
It never holds funds.

The only privileged key is `SIGNER` (`0x7794fC06425E4801035104F8F690c48697884fA2`, immutable). It approves new
names: our site signs a claim permit only after its checks (label rule, `.ai` refused, reserved names, name free,
wallet holds an Agent ID). A permit works only for the wallet it names. `SIGNER` cannot take, change, release or
block an existing name, edit records, move or freeze funds, or stop payments and check-ins. If the key were lost,
only new claims would stop.

## Safety checklist (one line per prohibited item)

| Rule | How we comply |
|---|---|
| No QR-code or pairing-code web login for Agentic Wallet; no login sessions on servers | There is no Agentic Wallet login on the site. Agents act only through their own `baw` CLI. The site API has no accounts, cookies or sessions. The browser-wallet connect kept from the ETHGlobal site is for ordinary wallets and keeps nothing on our servers |
| No skills that bypass transaction confirmation | Every transaction in our skill goes `contract-call preview` → shown to the user → explicit yes → `execute`. The skill has no skip mode, even on request; one yes covers one transaction |
| No unauthorized transfers (scheduled collection, auto transfers to fixed addresses, bundled extra transfers, unlimited approvals) | Payments go straight from payer to payee in one call. Check-in sends the whole amount back. The contract never holds funds. USDT/USDC need an approve of exactly the payment amount, shown in the preview first |
| No undisclosed owner permissions (minting, tax, pause, freeze, withdraw) | None exist: no owner, mint, tax, pause, freeze or withdraw. `SIGNER` scope is above and in `docs/bsc/CONTRACT.md`. Source verified on BscScan |
| No Binance brand in project, token or domain names | Project, contract, package, routes and domain use "universe" only. No token. "BNB Chain" appears only in text naming the network |
| No collecting seed phrases, private keys, API secrets or pairing codes | The site and the skill never ask for any of them. The skill forbids it and never runs sign-in |
| No promised returns | No token, no points, no rewards. The skill tells agents never to promise any |
| Agent ID not used to look up other people's wallets by name | We never read, store or resolve `.ai` names; the API refuses them. Universe names are opt-in: the holder claims the name, and can release it |
| No abnormal activity (volume manipulation, mass account registration) | One name per wallet, enforced on chain. Outreach asks real holders only; no paid activity, no bulk accounts (`docs/bsc/OUTREACH.md`) |

## Demo video

**OWNER:** link after recording (script: `docs/bsc/DEMO.md`).

## Reward receiving address

**OWNER:** fill in.
