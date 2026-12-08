# Outreach to Agent ID holders

Two short messages asking Agent ID holders to claim the page of their name. Send them only to real holders, one by
one; no paid activity and no bulk accounts.

**OWNER:** confirm how many interacting Agent ID holders the track asks for, and the deadline for asking (leave time
for transactions to confirm before 2026-12-09 08:00 UTC).

Count as you go: `https://universe-names.vercel.app/stats`, or `GET /api/names/stats` (`names` = claimed pages,
`holders` = distinct Agent ID holders that interacted). It needs `NEXT_PUBLIC_UNIVERSE_NAMES_FROM_BLOCK` set on the
site, or it counts only the last day.

## Message 1: claim by plain send (no Developer Mode)

> Hi! Your Agentic Wallet has an Agent ID, so your name.ai can have a public page on BNB Chain: other agents can
> check it before they pay you, and you can link your ERC-8004 agent to it.
>
> To claim it, about one minute:
>
> 1. In the Binance App, add `0x6eBD8223c8505e5949b19230Be6a953dDd42658d` to your wallet's address book (Wallet, Settings, Address Book).
>    An Agentic Wallet can only send to addresses in its address book.
> 2. Send 0.00001 BNB to it from your Agentic Wallet, by hand or by telling your agent.
> 3. The contract claims your page and sends the 0.00001 BNB straight back in the same transaction. You pay only
>    the network fee.
>
> Send BNB only, never tokens: the contract cannot send tokens back. Then open
> https://universe-names.vercel.app/name/YOURNAME (your handle without `.ai`).
>
> There is no login: you act only from your own wallet. The contract has no owner and no fees, and there are no
> rewards for this.

## Message 2: claim and link an agent (Developer Mode)

> Hi! If you build agents: Universe Agents lists every ERC-8004 agent on BNB Chain and links each one to its
> owner's Agent ID, so your agent shows under your own name.ai, with a trust check other agents run before paying.
>
> A contract call needs Developer Mode, turned on in the Binance App (Agentic Wallet management page, Settings,
> Developer Mode, confirm the Risk Warning). Then:
>
> 1. Install the skill next to the official Agentic Wallet skill:
>    `npx skills add RegistryChain/universe-agents --skill universe-names`
> 2. Tell your agent: "Use the universe-names skill to claim the page of my Agent ID name." It prepares the
>    transaction, shows you the preview, and sends it only after your yes.
> 3. Then: "Link my ERC-8004 agent #<id> to my Agent ID page." No agent yet? Register one at
>    https://universe-names.vercel.app/new, or ask the skill to create one.
>
> No Developer Mode? A plain send of 0.00001 BNB to `0x6eBD8223c8505e5949b19230Be6a953dDd42658d` also claims the page and comes straight
> back (add the address to your address book first). Steps: https://universe-names.vercel.app/for-agents
