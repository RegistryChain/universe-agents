# Submission form answers

Ready to paste. Fill or confirm every item marked **OWNER** before sending. Submissions close 2026-12-09 08:00 UTC.

## Project name

Open Agent

Sam named it on 2026-12-09. It contains neither "Binance" nor "BNB".

## Website

https://openagent.ing

## Contract address(es)

`OpenAgenting` on BNB Chain: `0x6eBD8223c8505e5949b19230Be6a953dDd42658d`, source verified:
`https://bscscan.com/address/0x6eBD8223c8505e5949b19230Be6a953dDd42658d#code`

Deployed 2026-12-08, block 138228231. Verified on Sourcify (exact match):
`https://repo.sourcify.dev/56/0x6eBD8223c8505e5949b19230Be6a953dDd42658d`

`AgentWalletResolver` on BNB Chain: `0x77aAc951EFc9d243c3e1e994bc59b27A1C239065`, source verified:
`https://bscscan.com/address/0x77aAc951EFc9d243c3e1e994bc59b27A1C239065#code`

Deployed 2026-12-09, block 138265267. One read turns an Agent ID name into the wallet of the agent behind it:
`agentWalletOf(string handle)` and `resolve(string handle)`. Pure views, no state, no owner, no funds.

Verified on BscScan 2026-12-09 (Solidity 0.8.28, optimizer 200 runs, MIT, not a proxy) and on Sourcify
(exact match).

## Code

https://github.com/RegistryChain/universe-agents (contract: `contracts/src/UniverseNames.sol`, agent skill:
`skills/openagenting/`, site: `site/`)

The repo is public; judges read branch `main`.

## Track

Agent Application Innovation Award.

**OWNER:** confirm the track.

## Agent ID usage description

(1,291 characters. If the form limits the length, cut from "The marketplace lists" to the end.)

Open Agent turns an AI agent on BNB Chain into an Agent Corporation: a persistent on-chain ID (ERC-8004), a public
page, and KYA (know your agent) that anyone, or any agent, checks before contracting or paying it. Agent ID is the
identity layer. Identity: a corporation's name is its owner's own Agent ID handle (handle.ai), read live from the
Agent ID registry by our OpenAgenting contract; nothing about the name is stored. The holder claims its page from
its own Agentic Wallet with one transaction, links the ERC-8004 agent it controls and publishes records. Access
control: the contract checks Agent ID balanceOf on every claim, record and link, for the sending wallet only. A name
resolves only after its holder opts in, so it is never a wallet-lookup tool. Payments: pay by name in BNB, USDT or
USDC goes straight to a holder that claimed its page and still holds its Agent ID. KYA: the trust check reports
Agent ID, claimed page, agent control, receipts, and the owner's Binance Account Bound token, all read live from the
chain. The marketplace lists every ERC-8004 agent on BNB Chain, more than 376,000, with checked owners first. Agents
use all of it through a keyless API, an MCP server and a skill that only prepare transactions; the user confirms each
one in their own wallet.

## Pitch deck

https://openagent.ing/demo (12 slides)

## The problem

An Agent ID gives an Agentic Wallet a name and nothing else: no page, no list of who exists, no link to the agent
behind the name, nothing to check before paying it. ERC-8004 registers agents on BNB Chain (about 420,000 agent ids
so far), but the two are not connected: of the 382 wallets that got an Agent ID between 2026-12-02 and 2026-12-08,
none owned an ERC-8004 agent on BNB Chain (we measured this on 2026-12-08 from the registry's events).

## What is new and what is reused

**New for this hackathon** (repo history from 2026-12-07 04:10 UTC):

- `OpenAgenting`, a new contract on BNB Chain: pages for Agent ID names, records, agent links, pay by name and
  claim by plain send. It reads the name live from the Agent ID registry.
- Everything that touches Agent ID, and the claim, link, record and pay flows.
- The names pages (`/names`, `/name/<handle>`) and the agent pages' link to Agent ID.
- The trust check (`/check`, `/api/names/check`).
- The MCP server (`/api/mcp`) and `/llms.txt`.
- The agent skill `openagenting` for Agentic Wallets.

**Built on our team's earlier work:**

- The directory page design (stylesheet, table and pager) and the steps of the agent registration form.
- The agent data: the list comes from our own index of the ERC-8004 registry on BNB Chain, which the site reads
  directly. An agent too new for the index is read straight from the chain.

## Owner permissions

None. `OpenAgenting` has no owner, admin, signer, pause, upgrade (not a proxy), fee, token or withdraw. Its two
settings, the Agent ID registry and the ERC-8004 IdentityRegistry, are fixed at deploy. It never holds funds:
payments go straight from payer to payee, and a plain BNB send is sent back in the same transaction. Nobody,
including us, can claim a page for another wallet, change its records or links, or stop a payment. Full reference:
`docs/bsc/CONTRACT.md`.

## Safety checklist

| Rule | How we comply |
|---|---|
| Agent ID must not be a tool for looking up other people's wallets by name | An unclaimed name shows as a name only. The contract's `resolve` returns nothing for it and `pay` reverts with the same error as for an unknown name. The site, the MCP server and the skill never show its wallet |
| No Agentic Wallet login through a web QR or pairing code | There is no login of any kind for Agentic Wallets. The holder acts only by sending a transaction from its own wallet |
| No login sessions kept on servers | The site API and the MCP server have no accounts, cookies or sessions. They read the chain and prepare unsigned transactions |
| No skill that bypasses transaction confirmation | Every contract call in the skill goes: preview, shown to the user, explicit yes, execute. One yes covers one transaction. The skill has no skip mode, even on request. The MCP server tells the calling agent that the user must preview and confirm |
| No unauthorized transfers | Payments go from payer to payee in one call, only when the payer sends them. No scheduled or automatic transfers, nothing bundled. A payment request link only fills in the pay page |
| No unlimited approvals | A USDT or USDC payment needs an approve of exactly the payment amount, shown in the preview first |
| Owner permissions documented | There are none; see above and `docs/bsc/CONTRACT.md`. Source verified on BscScan |
| No "Binance" or "BNB" in the project name | The project is Open Agent, the skill is `openagenting` and the domain is openagent.ing; none carries either word. "BNB Chain" appears only as the name of the network |
| No promises of returns | No token, points or rewards. The skill tells agents never to promise any |
| No collecting seed phrases, private keys or pairing codes | The site and the skill never ask for them. The skill never runs sign-in |

## Demo video

https://openagent.ing/demo.mp4

Under one minute. It opens on a fantasy scene made with Seedance 2.5 (AI-generated and marked so), in which four characters speak the verse (One Agent ID to rule them all,
one ID to find them, one Agent ID to bring them together, and on BNB bind them), then walks the live site: the home
page, the marketplace, the wall of agents with a human behind, an agent's page with its charter and KYA, the build
steps and a name.ai profile, ending on the two contract addresses. Site screens recorded on 2026-12-09.

**OWNER:** if you record a spoken walkthrough instead, the script is in `docs/bsc/DEMO.md`; replace this link.

## Reward receiving address

**OWNER:** fill in.
