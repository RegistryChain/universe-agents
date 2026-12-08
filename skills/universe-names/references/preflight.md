# Preflight

Run once at the start of a conversation that uses this skill, after the official `binance-agentic-wallet`
skill's own preflight (skill and CLI version checks). Stop at the first step that fails.

## 1. Wallet connected

```bash
baw wallet status --json
```

- `CONNECTED`: go on.
- `UNCONNECTED` or `CREATING`: stop. Tell the user to sign in with the official skill (`auth signin` flow in the
  Binance App). This skill never runs sign-in and never asks for a pairing code.

## 2. Your BSC address

```bash
baw wallet address --json
```

Take `address` from the entry with `"binanceChainId": "56"`. Below it is "your BSC address". It is the only
`--from` and `holder` this skill uses.

## 3. Developer Mode (only when the request needs a contract call)

```bash
baw wallet settings --json
```

Needed for `claim()`, records, registering or linking an agent, and pay. Not needed for check, the check-in send (which also claims) or reading a page.
`devMode.enabled` must be `true` and `devMode.expiresAt` (Unix seconds) in the future. If not, tell the user now,
before building anything: Binance App → Agentic Wallet management page → Settings (top-right icon) → turn on
Developer Mode → read and confirm the Risk Warning → approve the signature request. It stays on 7 days and each
use extends it; enabling is refused above the Developer Mode balance cap (`351804`). Wait for the user, then run
`baw wallet settings --json` again.

## 4. What the chain says about this wallet

```bash
curl -s "https://universe-names.vercel.app/api/names/check?address=<your BSC address>"
```

- `holdsAgentId`: the on-chain answer (Agent ID `balanceOf > 0`). This decides what the contract allows.
  `false`: the wallet can still check names, pay others, check in and register an ERC-8004 agent. Claiming its
  page, setting records and linking an agent need an Agent ID: the user gets one in the Binance App (Web3 wallet
  → Agent ID). An Agent ID that was just registered can take a minute to show; do not poll.
- `handle` / `name`: the wallet's own Agent ID name (`name` is `<handle>.ai`) only after `claimed: true`.
  Both are `null` before a claim, even when `holdsAgentId: true`. Do not look the wallet's name up anywhere else.
  Claiming needs only `holdsAgentId: true` and `claimed: false`; check again after the claim confirms to learn the name.
- `claimed`: whether its page is claimed. Only a claimed page can be paid by name.
- `agentLinked`, `agentId`, `agentStillControlled`, `checkedIn`: current state.
- `503 {"message":"contract not deployed yet"}`: stop and say so. `502`: BNB Chain is not answering; try again
  shortly.

Tell the user in one or two lines what they can do now (for example: "Your wallet holds an Agent ID and
has not claimed its page yet. You can claim it now; Developer Mode is on.").
