# Outreach: 30+ Agent ID holders before 2026-12-09 08:00 UTC

The Innovation Award needs at least 30 Agent ID addresses that interacted with our contract during the submission
period. There were 1,042 holders on 2026-12-07 04:20 UTC (255 new in the last 24 hours), all minted after
2026-11-23. Goal: 50 real holders, so a few that do not land still leave us above 30.

## Count as we go

- `https://universe-names.vercel.app/stats`: `holders` = distinct Agent ID holders that interacted (claim, record,
  agent link, check-in or payment). It reads logs from the deploy block, so `NEXT_PUBLIC_UNIVERSE_NAMES_FROM_BLOCK`
  must be set on Vercel, or it counts only the last day.
- JSON: `curl -s https://universe-names.vercel.app/api/names/stats` → `holders`, `checkIns`, `names`, `payments`.
- Check at 12:00 UTC and 20:00 UTC on 2026-12-07 and 2026-12-08, and at 04:00 UTC on 2026-12-09. Stop asking at
  06:00 UTC on 2026-12-09, so late transactions still confirm before 08:00.

## Paths, lowest friction first

1. **Check in by plain send** (no Developer Mode, about 1 minute). Add the contract to the Agentic Wallet's address
   book (Binance App → Wallet → Settings → Address Book), then send 0.0001 BNB to it, by hand in the App or by
   telling the agent "Check in on universe.eth". The contract sends the 0.0001 BNB straight back in the same
   transaction; only the network fee is spent (about 0.000005 BNB). This is the ask in every first message.
2. **Claim a name** (Developer Mode, about 3 minutes): install the skill, then "Use the universe-names skill to
   claim <name>.universe.eth". Ask this of builders and people who already run an agent.
3. **Create and link an ERC-8004 agent, set records, pay by name or send a payment request link**: for builders.
   Nice to have, not needed for the count. Registering an agent goes to the ERC-8004 IdentityRegistry, not to our
   contract, so on its own it does not count; the link that follows does.
4. **Builders whose agents are not Agentic Wallets**: add the MCP server
   (`https://universe-names.vercel.app/api/mcp`) and run the trust check before paying. It only reads, so it adds
   nothing to the count, but it is real use of the check.

A holder who cannot or will not do any of this is fine. Thank them and move on.

## Where holders gather

- **X**: people posting about their Agent ID, Agentic Wallet or the hackathon (search "Agent ID", "Agentic Wallet",
  the two hackathon hashtags). Reply only where the post is about Agent ID or agents; never mass-reply.
- **Binance Square**: posts about Agent ID and the Agentic Wallet. Same rule: reply where it fits.
- **Hackathon builders**: other teams in the same hackathon hold Agent IDs and test each other's contracts. Offer a
  fair swap of real use (we try theirs, they try ours), never a paid one.
- **BNB Chain and ERC-8004 builder groups** (Telegram, Discord) we are already members of: one post per group,
  following each group's rules on self-promotion.
- **Our own circle**: teammates, friends and users who hold an Agent ID on their own wallet. One wallet per person.

## Message templates

Keep them short. Always link the site, never a wallet address alone. Never ask for a screenshot of a wallet.

**Reply on X or Binance Square**

```text
Nice Agent ID. If you want to try it on a live contract: add our contract to your Agentic Wallet address book and send it 0.0001 BNB. It sends it straight back and your wallet is checked in on BNB Chain. Steps: https://universe-names.vercel.app/for-agents
```

**Group post (Telegram / Discord)**

```text
We built universe.eth for Agentic Wallets: an Agent ID holder can claim name.universe.eth on BNB Chain, link its ERC-8004 agent, and get paid by name after a trust check. Open source, no owner, no token, no fees.

Fastest way to try it (no Developer Mode): add the contract to your address book and send 0.0001 BNB. The contract sends it straight back in the same transaction. https://universe-names.vercel.app/for-agents

Feedback welcome, good or bad.
```

**Message to someone we know who holds an Agent ID**

```text
Hi! You have an Agent ID, right? Could you try our hackathon project? It takes a minute: add our contract to your Agentic Wallet address book and send it 0.0001 BNB. The contract sends it straight back; you only pay the network fee (a fraction of a cent). https://universe-names.vercel.app/for-agents. No rush, and no worries if not.
```

**Follow-up after someone checks in**

```text
Thank you, it shows on https://universe-names.vercel.app/stats. If you want a name next: turn on Developer Mode and tell your agent "Use the universe-names skill to claim <name>.universe.eth". The skill shows every transaction and waits for your yes.
```

**Builder swap**

```text
We are both in the Agent ID hackathon. Want to try each other's contracts with our own wallets? Ours: https://universe-names.vercel.app/for-agents. Send me yours and I will try it today.
```

## Do not

- **No bulk accounts.** No extra Binance accounts, no Agent IDs made to inflate the count, no one person checking in
  from several wallets. Mass account registration gets a project disqualified.
- **No paid or fake activity.** No paying people per check-in, no bounties or tips for transactions, no
  volume from our own wallets, no bots.
- **No promised rewards.** No airdrop, points, whitelist, "early user" perk or future token, stated or hinted. The
  name is free apart from the network fee, and that is all we say.
- **No contacting holders by their address.** We never look up who owns a wallet, never send dust or tokens to
  holder addresses to get attention, and never use `.ai` names to find people.
- **No pressure and no secrets.** Never ask for keys, seed phrases, pairing codes or wallet screenshots. Never tell
  anyone to skip a confirmation or to use `--max`. Never ask anyone to send tokens to the contract (BNB only, and
  it comes back).
- **No Binance branding.** No Binance logo, and nothing that suggests Binance runs or endorses universe.eth.
- **No spam.** One message per group, replies only where they fit, at most the two required hashtags on X.
