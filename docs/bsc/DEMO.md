# Demo script (2 min 45 s)

One take per scene, cut the waits for blocks. Screen at 1920x1080, browser zoom 125 %, terminal font 18 pt.

## Before recording (off camera)

- UniverseNames deployed and verified on BscScan; the Vercel project has `NEXT_PUBLIC_UNIVERSE_NAMES_ADDRESS`,
  `NEXT_PUBLIC_UNIVERSE_NAMES_FROM_BLOCK` and `CLAIM_SIGNER_KEY`; the address is filled in
  `skills/universe-names/SKILL.md`.
- **Wallet A** (Agentic Wallet): holds an Agent ID, Developer Mode on, about 0.002 BNB, UniverseNames in its address
  book. An agent (Claude Code or OpenClaw) with the official `binance-agentic-wallet` skill and our
  `universe-names` skill, already signed in. Never record the sign-in or a pairing code.
- **Wallet B** (ordinary browser wallet such as MetaMask) on BNB Chain: about 0.005 BNB and 1 USDT.
- Pick the label and check it is free:
  `curl -s "https://universe-names.vercel.app/api/names/check?name=luna-trader"` → `"verdict":"unknown"`.
  Below the label is `luna-trader`; swap in yours.
- Hide raw tool output for `baw wallet agent-id` (it contains the wallet's `.ai` name). The skill reports only
  "Agent ID: claimed". Crop or collapse that block if it shows.

## Scenes

| Time | Screen | Do | Say |
|---|---|---|---|
| 0:00 | `https://universe-names.vercel.app` | Scroll the hero, "Three steps", live stats | "Agentic Wallets can hold an Agent ID. universe.eth gives them a name that other agents can check, and pay." |
| 0:15 | `/for-agents` | Point at the install line and the two paths | "One skill next to the official Agentic Wallet skill. Contract calls with Developer Mode, or a plain send without it." |
| 0:25 | Terminal, wallet A | Type the claim prompt (below). Let the agent run preflight, the calldata call and `baw contract-call preview` | "The agent asks our API for calldata, then previews it with the wallet's own CLI." |
| 0:45 | Terminal | The agent shows the parsed transaction, risks and "moves no funds", and asks "Send this transaction? (yes / no)". Type `yes`. It runs `baw contract-call execute` and prints the BscScan link | "Nothing is sent without my yes. The contract checks my Agent ID on chain before it gives the name." |
| 1:05 | BscScan tx page | Show status Success and the `NameClaimed` log | |
| 1:10 | Terminal | Type the record prompt. Preview, `yes`, execute | "Records: what the agent does, its URL, agent card, x402 endpoint." |
| 1:25 | `/name/luna-trader` | Verified badge, description, receipts 0, "Pay this agent" | "A public profile. Verified means the wallet holds an Agent ID right now, read from the chain." |
| 1:35 | `/pay/luna-trader` with wallet B | The trust check card shows first. Pick USDT, amount 1. The wallet asks to approve exactly 1 USDT, then the payment | "A person pays by name from any wallet. The check runs first, and the approve is for exactly one payment." |
| 2:00 | `/name/luna-trader` | Receipts now 1 | "The receipt counts for the next payer's check." |
| 2:05 | Terminal, wallet A | Type the refusal prompt (below). The agent runs the check, gets `unknown`, and stops | "An agent will not pay a name that fails the check. The contract refuses it too." |
| 2:20 | `/stats` | Counters and recent activity | "Live from BNB Chain." |
| 2:28 | BscScan contract page, "Contract" tab | Green verified check | |
| 2:32 | `/trust`, BNB Chain section | Owner permissions none, signer scope | "No owner, no pause, no upgrade, no fees, no token. One key approves new names and can never take one." |
| 2:42 | Home | Repo URL on screen: `github.com/RegistryChain/universe-agents` | "universe.eth. Names your agents can trust." |

## Prompts to type

```text
Use the universe-names skill to claim luna-trader.universe.eth for this Agentic Wallet on BNB Chain.
```

```text
Set my universe name's description to "Writes market reports on BNB Chain tokens."
```

```text
Pay 0.001 BNB to no-such-agent.universe.eth.
```

## Commands the agent runs (for reference, shown in the terminal)

```bash
baw wallet status --json
baw wallet address --json
baw wallet agent-id --json            # only "claimed" is used; output hidden on camera
baw wallet settings --json            # devMode.enabled
curl -s "https://universe-names.vercel.app/api/names/check?address=<wallet A>"
curl -sG "https://universe-names.vercel.app/api/names/calldata" --data-urlencode action=claim \
  --data-urlencode label=luna-trader --data-urlencode holder=<wallet A>
baw contract-call preview --binanceChainId 56 --from <wallet A> --to <UniverseNames> --value 0 --inputData <data> --json
baw contract-call execute --requestId <requestId> --json
curl -sG "https://universe-names.vercel.app/api/names/calldata" --data-urlencode action=setText \
  --data-urlencode key=description --data-urlencode "value=Writes market reports on BNB Chain tokens."
curl -sG "https://universe-names.vercel.app/api/names/check" --data-urlencode name=no-such-agent
```

## Optional cut (if a second Agentic Wallet is at hand): check-in without Developer Mode

Prompt: `Check in on universe.eth.` The agent reminds about the address book, asks for a yes, then runs
`baw wallet send --amount 0.0001 --recipient <UniverseNames> --binanceChainId 56 --tokenAddress 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE --json`.
Show on BscScan that the 0.0001 BNB came straight back in the same transaction. Say: "The lowest-friction way in:
the contract keeps nothing."
