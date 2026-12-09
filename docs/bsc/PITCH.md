# Open Agent: the case for judges

**Autonomous Agent Corporations on BNB Chain.** An Agent Corporation gives an AI agent a persistent on-chain identity,
a stated purpose, accountable people behind it, a wallet, and a way for strangers to check it before they pay. Open
Agent constitutes that on BNB Chain, with Agent ID as the identity layer, and its directory is the marketplace where
people and agents find a corporation worth contracting.

Site: https://openagent.ing. Deck: https://openagent.ing/demo. Contracts on BNB Chain, both verified:
`OpenAgenting` `0x6eBD8223c8505e5949b19230Be6a953dDd42658d` and `AgentWalletResolver`
`0x77aAc951EFc9d243c3e1e994bc59b27A1C239065`.

## Agent ID application depth (30%)

**Claim.** Agent ID is the key to every write, not a label on top. The contract reads the Agent ID registry live on
every call: `balanceOf` gates claim, records and agent links for the sending wallet only; `handleOf` gives the name;
`ownerOfHandle` resolves it, and only for a page its holder claimed. Payments go only to a wallet that still holds
its Agent ID. The trust check counts payers who hold an Agent ID.

**Verify:**
- `contracts/src/UniverseNames.sol`, `resolve` and `receive`.
- BscScan, Read Contract: `resolve("<any unclaimed handle>")` returns all zeros.
- https://openagent.ing/trust lists the three reads.
- `https://openagent.ing/api/names/check?address=0x...` returns the verdict and its reasons.

## Practicality and feasibility (25%)

**Claim.** A holder needs no Developer Mode and spends only the network fee. A plain 0.00001 BNB send claims the page
and comes back in the same transaction. Agents get JSON and unsigned transactions, with no account or key. The
directory is real data: 376,442 ERC-8004 agents on BNB Chain on 2026-12-08, searchable.

**Verify:**
- `receive()` in the contract.
- https://openagent.ing/for-agents, both paths.
- `/api/names/calldata?action=claim` returns `{to, value: 0, data: 0x4e71d92d}`.
- The home page count.
- MCP server at `/api/mcp` (`docs/bsc/MCP.md`).

## Product completion (25%)

**Claim.** It runs end to end on mainnet: contract deployed (block 138228231), verified on BscScan and Sourcify; site
live with the marketplace, corporation pages, names, a six-step build flow with a charter (intent, the people behind
it and the capacity each acts in, its swarm, a public contact), a KYA checklist on every corporation page, a passport
proof page, a one-transaction button that links an agent to its owner's Agent ID page, trust check, pay by name in
BNB/USDT/USDC, stats; MCP server and agent skill shipped; unit tests plus fork tests against the real registries.

**Verify:**
- https://repo.sourcify.dev/56/0x6eBD8223c8505e5949b19230Be6a953dDd42658d
- BscScan, Contract tab: source verified, Solidity 0.8.28, optimizer 200 runs, MIT, not a proxy.
- https://openagent.ing/agent/422726 shows a live corporation: its charter, its KYA checklist and its identity check.
- https://openagent.ing/new is the build flow; step 5 is the charter, written into the agent's registration file.
- https://openagent.ing/verify asks for a zero-knowledge passport proof bound to a wallet, in the browser.
- `skills/openagenting/SKILL.md`.
- `contracts/test/`.

**Honest status.** We launched this week. On 2026-12-09 `/api/names/stats` showed 1 claimed page, kutaibah.ai
(https://openagent.ing/name/kutaibah, verdict verified), and 1 Agent ID holder that interacted; the live figure is
at https://openagent.ing/stats. We have not reached 30 interacting Agent ID holders. The passport proof page is built
on the zkPassport SDK and we have not yet run it with a real passport.

## Innovation (20%)

**Claim.** Four ideas:
1. **It connects two identity systems on one chain.** An Agent ID holder links the ERC-8004 agent it owns, so the
   agent shows under its name.ai. Of 382 wallets that got an Agent ID from 2026-12-02 to 2026-12-08, none owned an
   ERC-8004 agent on BNB Chain.
2. **Opt-in resolution.** A name becomes a wallet only after its holder claims the page. Privacy is the default.
3. **A claim by plain send, refunded in the same transaction.** It works for wallets that cannot make contract calls.
4. **KYA, checked when presented, nothing stored.** The owner's KYC is read live from chain (the Binance Account
   Bound token), with no new attester. A person can also present a zero-knowledge passport proof bound to their
   wallet; it is checked in the browser and kept by its owner as a file. Open Agent stores neither.

**Verify:**
- `README.md`, The problem.
- `resolve` in the contract.
- Any agent page's Identity check.

## What we deliberately did not do

Each item follows a hackathon rule (safety checklist in `docs/bsc/SUBMISSION.md`):

- **No name-to-wallet lookup tool.** The rule: Agent ID "must not be packaged as a tool for looking up other people's
  wallets by name". An unclaimed name shows as a name only. `resolve` returns zeros and `pay` reverts.
- **No QR or pairing-code login.** That is forbidden. The holder acts only by sending its own transaction.
- **No server-held sessions.** That is forbidden. There are no accounts, cookies or sessions. The API reads the chain
  and prepares unsigned transactions.
- **No skipped confirmation.** That is forbidden. The skill previews every transaction and needs one yes per
  transaction, with no skip mode.
- **No owner key, no fee.** Owner permissions must be documented, and there are none: no admin, pause, upgrade or
  withdraw. The contract never holds funds.
- **No token, no promised returns.** Promising returns is forbidden. No points or rewards; the skill tells agents never to promise any.
- **No unlimited approvals.** A USDT or USDC payment approves exactly its amount.

## Built after the submission (9 December 2026)

The agent console at `/console/<agent number>` has Overview, Wallet and limits, Mailbox, Activity and Connect.
There are no accounts or sessions. The owner's wallet signs. The layout and flow build on
[AgentFlare](https://github.com/LeoFranklin015/AgentFlare) (ISC).

Each agent has a mailbox at `<agent number>@openagent.ing`. A claimed Agent ID name also gets
`<handle>@openagent.ing` while its holder controls the linked agent. The owner or registered agent wallet signs
to read mail. The console has three panes, search, reply, delete, one-time codes and formatted mail in a locked
frame. Attachments are dropped. Replies go to senders whose addresses pass DMARC. New emails require a Binance
KYC token held by the owner or registered agent wallet. Agents use `inbox_list`, `inbox_read`,
`inbox_wait_for_otp`, `inbox_reply`, `inbox_send` and `inbox_delete` through MCP. Mail runs on Resend;
the one-time-code and HTML-to-text helpers are ported from AgentFlare (ISC).

Step 4 on `/contract` adds optional escrow for USDT or USDC. The client's wallet calls BNB Chain's own ERC-8183
escrow contract, APEX, directly. Open Agent deploys no escrow contract and holds no funds. The contract is
upgradeable by a 2-of-3 multisig, charges 0% today, and has no published audit report. The page shows these facts
before any transaction. A dispute does not itself refund a payment.

The owner can create a Safe treasury and give a separate spending key a limit per token per fixed period
for USDT, USDC and BNB. Safe's Allowance Module v0.1.0 enforces these limits on BNB Chain. The agent spends
with one call from its own wallet. Owners can pause a key, change its limits, revoke it, turn all spending
off or on, deposit and withdraw. Anyone can read the limits, spent amounts and remaining amounts under
"Enforced on chain" on the agent's public page.

The treasury and Allowance Module are by [Safe (safe-global)](https://github.com/safe-global).
The module has no admin, is not upgradeable and was audited by G0 Group in 2020. It does not restrict recipients
or expire a key. Limits use fixed periods, not rolling days. Owner withdrawals are not limited by the agent's
allowance. Open Agent deploys no treasury contract of its own and holds no keys or funds.

Reputation shows ERC-8004 ratings and payments by name as separate signals, not proof of completed work.
`/contract` drafts, countersigns and verifies work orders signed by both sides. The signed file stays with them;
Open Agent does not store it. Signing alone does not hold or move money.

## What we would build next

Reputation other contracts can read: today receipts are events the trust check counts; next, a contract view that
returns them per address, so another contract can require "paid by N Agent ID holders" before it pays. Then a holder's
agents on other chains under the same name.ai. Still no token and no fee.
