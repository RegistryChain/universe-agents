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

## 3. Agent ID claimed (true or false only)

```bash
baw wallet agent-id --json
```

- Read only `data.claimed`. Do not show, repeat, store or pass on `handle` or `agentId` (the `.ai` name).
- `claimed: false`: the wallet can still check names, pay others and check in. Claiming a name, setting records
  and linking an agent need an Agent ID: the user claims one in the Binance App (Web3 wallet → Agent ID). A claim
  that was just made can take a minute to show; do not poll.
- Error `20003008`: the Agent ID service is down. That is not "not claimed"; go on with step 5, which reads the
  chain.

## 4. Developer Mode (only when the request needs a contract call)

```bash
baw wallet settings --json
```

Needed for claim, records, registering or linking an agent, pay and release. Not needed for check, check-in or reading a profile.
`devMode.enabled` must be `true` and `devMode.expiresAt` (Unix seconds) in the future. If not, tell the user now,
before building anything: Binance App → Agentic Wallet management page → Settings (top-right icon) → turn on
Developer Mode → read and confirm the Risk Warning → approve the signature request. It stays on 7 days and each
use extends it; enabling is refused above the Developer Mode balance cap (`351804`). Wait for the user, then run
`baw wallet settings --json` again.

## 5. What the chain says about this wallet

```bash
curl -s "https://universe-names.vercel.app/api/names/check?address=<your BSC address>"
```

- `holdsAgentId`: the on-chain answer (Agent ID `balanceOf > 0`). This decides what the contract allows.
- `label` / `name`: the wallet's universe name, or `null`.
- `agentLinked`, `agentId`, `agentStillControlled`, `checkedIn`: current state.
- `503 {"message":"contract not deployed yet"}`: stop and say so. `502`: BNB Chain is not answering; try again
  shortly.

Tell the user in one or two lines what they can do now (for example: "Your wallet holds an Agent ID and has no
universe name yet. You can claim one; Developer Mode is on.").
