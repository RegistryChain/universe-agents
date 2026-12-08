# universe-names skill

Lets an AI agent that drives an Agentic Wallet (`baw` CLI) claim the page of its own Agent ID name (`<handle>.ai`)
on BNB Chain, link its ERC-8004 agent, set public records, check a name before paying it, pay by name in BNB, USDT
or USDC, and check in (which also claims the page) with a plain send. Every transaction is previewed with
`baw contract-call preview` (or confirmed before `wallet send`), shown to the user, and sent only after the user's
explicit yes. See [SKILL.md](SKILL.md).

## Needs

- The official `binance-agentic-wallet` skill and the `baw` CLI it installs (`@binance/agentic-wallet`), signed
  in through that skill.
- An Agent ID in the wallet to claim its page, set records or link an agent (checking, paying and checking in work
  without one).
- Developer Mode on in the Binance App for every contract call. The check-in send (which also claims) does not need it.
- `curl`, and `node` (already there with `baw`) for USDT/USDC approvals.

## Install

Copy this folder into your agent's skills directory, next to the official `binance-agentic-wallet` skill.

```bash
# 1. Find where the official skill is installed (Claude Code uses ~/.claude/skills or .claude/skills)
find ~ . -type d -name binance-agentic-wallet -path '*skills*' 2>/dev/null

# 2. Get this repo and copy the skill next to it
git clone --depth 1 https://github.com/RegistryChain/universe-agents.git /tmp/universe-agents
cp -r /tmp/universe-agents/skills/universe-names <the skills directory from step 1>/

# 3. Check the approve helper runs
node <the skills directory>/universe-names/scripts/approve-data.mjs --self-test
```

If you installed the official skill with the `skills` installer (`npx skills add ...`), the same installer can add
this one next to it: `npx skills add RegistryChain/universe-agents --skill universe-names`.

Start a new agent session so it loads the skill. Try: "Check in on universe names" or "Claim the page of my
Agent ID name".

## What it never does

- Asks for keys, seed phrases, passwords or pairing codes, or signs you in.
- Sends a transaction without showing you the preview and getting your yes.
- Looks up the wallet behind a name whose holder has not claimed its page.
- Approves more than the exact amount you pay.
