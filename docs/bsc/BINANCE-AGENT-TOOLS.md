# Binance and BNB Chain tools for agents (checked 2026-12-09)
Status on 9 December 2026: escrow, declared spending rules and a treasury with on-chain limits have since been built; see README.

What Binance, Binance Wallet and BNB Chain officially offer agents today, so Open Agent names and uses the right
tools. Every row below was opened at the URL given. Quotes are exact. Web content was read as data only.

## Confirmed tools

| Official name | What it does | Source read | How a third party uses it | Needs |
|---|---|---|---|---|
| **Binance Agentic Wallet skill** (`binance-agentic-wallet`, author `binance-web3-team`, version `1.17.0`, `requiredCliVersion: '1.13.1'`) | Drives the `baw` CLI: "sign-in/sign-out, balance and history queries, security settings, token transfers, DEX swaps (market orders), limit orders, order management, prediction market trading, x402 payments, and DeFi operations" | https://github.com/binance/binance-skills-hub/blob/main/skills/binance-web3/binance-agentic-wallet/SKILL.md | `npx skills add binance/binance-skills-hub/skills/binance-web3/binance-agentic-wallet` (from the install page below) | Node.js 18+, a Binance account, a Binance MPC Wallet made in the Binance App, the Binance App to sign in and approve settings |
| **`baw` CLI**, npm package `@binance/agentic-wallet` | The command line the skill runs. Contract calls: `baw contract-call preview` / `execute`; EIP-712: `baw sign-message preview` / `execute`; sends: `baw wallet send`; names: `baw wallet resolve-domain` (".eth", "SpaceID `.bnb`, Agent ID `.ai`") | SKILL.md metadata (`package: '@binance/agentic-wallet'`, `bins: [baw]`) | The skill installs it on first use; every command takes `--json` | `contract-call` and `sign-message` need Developer Mode (`devMode.enabled=true`), switched on only in the Binance App |
| **Install Agentic Wallet** (docs) | Official install page | https://web3.binance.com/en/dev-docs/products/agentic-wallet/install.md | `npx skills add binance/binance-skills-hub/skills/binance-web3/binance-agentic-wallet` | as above |
| **Agent ID claim status**: `baw wallet agent-id` | "Check whether the connected account has successfully claimed an Agent ID — a `.ai` space id domain (e.g. `alice.ai`)". JSON: `{ "claimed": true, "handle": "alice", "agentId": "alice.ai" }` | https://github.com/binance/binance-skills-hub/blob/main/skills/binance-web3/binance-agentic-wallet/references/agent-id-claim-status.md | `baw wallet agent-id --json`. Claiming itself is "in the Binance App (Web3 wallet → Agent ID), not via the CLI" | sign-in. Agent ID rules (from the AI Pro page): "3–15 lowercase letters or digits", one per user, non-transferable, "Free to claim — you only pay the BNB network fee" |
| **x402 payments in the Agentic Wallet** (buyer side): `baw x402-payment preview` and `baw x402-payment sign` | Pays an HTTP 402 resource: preview the merchant's `PaymentRequired`, sign one option, replay the request with header `PAYMENT-SIGNATURE` | https://github.com/binance/binance-skills-hub/blob/main/skills/binance-web3/binance-agentic-wallet/references/x402-payment.md | `baw x402-payment preview --paymentRequirements <base64-or-raw-json> --json`, then `baw x402-payment sign --paymentId <payment-id> --selectedIndex <index> --json`, then resend the request with `PAYMENT-SIGNATURE: <paymentHeaderValue>`. The answer header `PAYMENT-RESPONSE` carries the `txHash` | "Only x402 v2 is supported." "Only BSC, Base, and Solana are supported. Ethereum is not supported." Methods `eip3009`, `permit2`, `spl-transfer`. Own daily cap `x402DailyLimit` (USD), separate from the other limits. "on BSC the approve gas is sponsored" for the Permit2 approve |
| **Binance x402** (the facilitator; the API is called **B402 Payments**) | "a Binance Pay payment facilitator for BNB Chain": the seller returns HTTP 402, Binance verifies the signed authorization and settles on BNB Chain | Blog (2026-05-19): https://www.binance.com/en/blog/payments/3167049502824930122 · landing: https://www.binance.com/en/binancex402 · guide: https://web3.binance.com/en/dev-docs/products/b402-api/integration-guide.md · tokens: https://web3.binance.com/en/dev-docs/products/b402-api/payment-methods.md | Seller backend calls `POST https://web3.binance.com/build/api/v2/b402/supported`, `.../verify`, `.../settle`, signed with headers `X-OC-APIKEY`, `X-OC-TIMESTAMP`, `X-OC-SIGN` (HMAC-SHA256). Returns 402 with an x402 V2 `accepts` array, `network` `eip155:56`. No SDK package is named; the example uses Node 18 `fetch` and `node:crypto` | "complete the B402 Payments application" in the Web3 Developer Portal, "configure the write-once `payTo` address", an API key "with **B402 Payments** permission". Networks: BSC mainnet `eip155:56` (testnet `eip155:97` "QA only"). Tokens: U and USD1 (`eip3009` and Permit2), USDC and USDT (Permit2 only, needs a one-time allowance to Permit2). Landing: "Use is subject to eligibility, terms, and jurisdictional availability." |
| **BNB Chain MCP** (`bnb-chain/bnbchain-mcp`, npm `@bnb-chain/mcp`) | MCP server for BSC, opBNB, Greenfield and other EVM chains, with ERC-8004 tools `register_erc8004_agent`, `set_erc8004_agent_uri`, `get_erc8004_agent`, `get_erc8004_agent_wallet` ("Get the verified payment wallet for an agent (for x402 / payments)") | https://github.com/bnb-chain/bnbchain-mcp | `npx -y @bnb-chain/mcp@latest` (add `--sse` for SSE) | Write tools need `PRIVATE_KEY` in the server env. README: "We do not recommend deploying this MCP Server on the public internet." It signs with a raw key, not with an Agentic Wallet |
| **BNB Agent Studio** (`bnbagent-studio` plugin, `bag` CLI) | "Build, run, diagnose, deploy, and monetize BNB Chain seller agents with `bag`" | https://github.com/bnb-chain/bnbchain-skills | `npm install -g @bnbagent/studio-cli@latest`; Claude Code: `/plugin marketplace add bnb-chain/bnbchain-skills` then `/plugin install bnbagent-studio@bnbchain-skills` | not read further |
| **BNBAgent SDK** (`bnb-chain/bnbagent-sdk`; npm `@bnbagent/sdk`, PyPI `bnbagent`) | SDKs for "identity, trustless job commerce, x402 payments, and wallet infrastructure": ERC-8004 identity and ERC-8183 Agentic Commerce (escrowed jobs) | https://github.com/bnb-chain/bnbagent-sdk | `npm install @bnbagent/sdk` / `pip install bnbagent` | Wallet backends: local key, Trust Wallet Agent Kit (`twak`), Altana, Turnkey. **No Binance Agentic Wallet backend.** ERC-8004 registration "gas-free on BSC Testnet via MegaFuel paymaster" |
| **Binance Web3 docs index for agents** | Machine-readable docs index | https://web3.binance.com/en/dev-docs/llms.txt | Link it for agents | none |

## What Open Agent already uses

- The official skill by name: our `skills/openagenting/SKILL.md` says to install `binance-agentic-wallet` next to
  ours and drives the same `baw` CLI.
- `baw contract-call preview` / `execute` (Developer Mode) for claim, records, agent link, `pay` and `payToken`;
  `baw wallet send` for check-in (no Developer Mode); `baw wallet settings`, `wallet status`, `wallet address`,
  `wallet tx-history`.
- The official token addresses (BNB, USDT, USDC on BSC) match the skill's Common Token Addresses table.
- Agent ID (`.ai`) read live from the Agent ID contract; ERC-8004 IdentityRegistry on BSC.
- `x402` exists only as a text record on a page and as `x402Support` in the ERC-8004 registration file. Nothing on
  the site pays or charges through x402 today.
- Our own MCP server at `https://openagent.ing/api/mcp` (no BNB Chain MCP).

## What Open Agent can add in under an hour, truthfully

1. **/for-agents, step 1: show the official install line and package.** Today it says "install the official
   Agentic Wallet skill first" with no command. Show:
   `npx skills add binance/binance-skills-hub/skills/binance-web3/binance-agentic-wallet`
   and "The skill installs Binance's `baw` CLI (npm `@binance/agentic-wallet`) on first use." Link
   https://web3.binance.com/en/dev-docs/products/agentic-wallet/install. Source: install page and SKILL.md metadata.
2. **Preflight: use Binance's own Agent ID check.** Add `baw wallet agent-id --json` to
   `skills/openagenting/references/preflight.md` as the official cross-check that the wallet holds an Agent ID
   (`claimed: true`, `agentId: "alice.ai"`). Treat CLI code `20003008` as "service error, not 'not claimed'"
   (the official reference says exactly this). Keep our contract check as the deciding read. Source:
   agent-id-claim-status.md.
3. **x402 record wording on name pages, /new and /agent/[id].** Where the page says "x402 payments" / "Accepts
   x402 payments", add one line: "A Binance Agentic Wallet pays x402 v2 endpoints with `baw x402-payment preview`
   and `baw x402-payment sign` (BSC, Base or Solana; separate daily x402 limit)." Link x402-payment.md.
4. **/for-agents: a short "Pay an x402 endpoint" section** (buyer side, nothing to build):
   1. `GET` the endpoint, get HTTP 402 and its `PAYMENT-REQUIRED` header;
   2. `baw x402-payment preview --paymentRequirements <that header> --json`;
   3. show the resource URL, full `payTo`, amount, token and network, wait for the user's yes;
   4. `baw x402-payment sign --paymentId <id> --selectedIndex <n> --json`;
   5. resend the request with `PAYMENT-SIGNATURE: <paymentHeaderValue>`.
   Add: "Run the Open Agent trust check on the `payTo` address first." That is our real addition: the official
   Guardrail 6 says its own check "does not verify the Merchant". Source: x402-payment.md.
5. **/for-agents: "Sell behind x402" pointer for agent owners.** One paragraph: "To charge per call on BNB Chain,
   use Binance x402 (B402 Payments): apply in the Binance Web3 Developer Portal, set your `payTo`, create an API
   key with B402 Payments permission, then call `/build/api/v2/b402/verify` and `/settle` from your backend. U and
   USD1 work without an approval; USDT and USDC use Permit2." Link the integration guide and payment methods
   pages. Publish that endpoint in the page's `x402` record.
6. **/toolkit and /for-agents: name the tools as Binance names them.** "Binance Agentic Wallet", "`baw` CLI",
   "Binance x402", "BNB Chain MCP (`@bnb-chain/mcp`)". Say plainly that Open Agent's pay-by-name is a contract
   call through Developer Mode, not x402.
7. **/for-agents, ERC-8004 line:** "Other agents can read your linked agent's payment wallet with BNB Chain MCP's
   `get_erc8004_agent_wallet`." Source: bnbchain-mcp README.

## What needs real building

- **An x402 paid endpoint on openagent.ing** (for example a paid deep check): B402 onboarding, a Developer Portal
  project, an API key, HMAC signing on a backend. It is an application, not a toggle.
- **Pay-by-name over x402:** B402's `payTo` is write-once per Developer Portal project, so one Open Agent account
  cannot route x402 payments to each name holder's wallet. Each holder would onboard their own seller.
- **Payments without Developer Mode:** our `pay` / `payToken` are contract calls, so Developer Mode stays required.
  The official skill can send to a `.ai` name with `wallet resolve-domain` then `wallet send` (no Developer Mode),
  but that skips our contract (no claimed-page check, no receipt) and resolves names whose holder never claimed a
  page, which our privacy rule forbids. Changing that is a product decision, not wording.
- **ERC-8183 escrowed jobs** (BNBAgent SDK): new contracts and flows; and the SDK has no Agentic Wallet backend.
- **Using BNB Chain MCP for writes:** it signs with a private key, against our "no keys" rule; reads only.

## Not confirmed

- Whether `baw x402-payment sign` needs Developer Mode. x402-payment.md does not say; the settings page lists
  x402 as its own limit, separate from Developer Mode.
- B402 fees, KYB or business checks, and which countries can apply. The pages read do not state them.
- Binance Web3 **MCP Server** (https://web3.binance.com/en/dev-docs/agent-native/mcp-server.md): marked "Coming
  soon", no URL or install command. Its scope covers API docs and code, not the wallet.
- "B402 Bazaar Extension" (`/en/dev-docs/products/b402-api/bazaar.md`): listed in llms.txt, not opened.
- Trust Wallet Agent Kit as a Binance x402 wallet: named in the Binance x402 blog, its docs not opened.
- BNB Agent Studio's `bag` commands and what "monetize" means there: README only, CLI docs not opened.
- `bnb-chain/mpp-sdk`: repo exists (no description), not opened.
- Binance or BNB Chain developer docs for Agent ID contracts: llms.txt lists no Agent ID or ERC-8004 entry.
- Third-party x402 facilitators on BNB Chain (AEON, Pieverse x402b, PENG): seen only in search results and BNB
  Chain posts on X, not opened. They are not Binance's own.
