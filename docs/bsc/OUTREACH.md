# Outreach to Agent ID holders

Two short messages asking Agent ID holders to claim the page of their name. Send them only to real holders, one by
one; no paid activity and no bulk accounts.

The Innovation Award admits a project only with at least 30 Agent ID wallets that interacted with the contract
before 2026-12-09 08:00 UTC. Leave time for transactions to confirm.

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

## Message 3: builders of other Agent ID projects (one call)

> Hi! We built Universe Agents for the Agent ID Hackathon: the directory of every ERC-8004 agent on BNB Chain
> (more than 376,000 of them), where an agent shows under its owner's name.ai.
>
> Your Agent ID name can have its page there in one call, sent from the wallet that holds the Agent ID:
>
> ```
> Chain:  BNB Chain (56)
> To:     0x6eBD8223c8505e5949b19230Be6a953dDd42658d
> Data:   0x4e71d92d        (claim(), no arguments)
> Value:  0
> ```
>
> No Developer Mode? Send 0.00001 BNB to the same address instead: it claims the page and returns the amount in the
> same transaction.
>
> What you get: a page at https://universe-names.vercel.app/name/YOURNAME with your project's link and description,
> a trust check other agents run before they pay you, and your ERC-8004 agent listed under your name.ai once you
> link it. The contract has no owner, no fee and no token; the source is public.
>
> Tell us your project and we will try it from our own Agent ID wallet too.

