# How Open Agent can earn money later, and what to build now

Research study, 10 December 2026. Evidence for the owner's request: "in future we want to monetize the directory,
even if something now free we would want to monetize in future, study well how we do this and build around it".
This is evidence and a recommendation, not a decision. Every web source was read on 2026-12-10 unless a line says
otherwise. Sureness marks: **[confirmed]** read on the primary source; **[reported]** from a third party;
**[could not verify]** no source found.

---

## One-page summary

1. **The directory itself should stay free for good. Every comparable that matters keeps discovery free and charges
   next to it.** Coinbase does not bill Bazaar discovery queries [confirmed]. Smithery shut its paid hosting on
   2026-10-31 and kept only the free registry [confirmed]. Google stopped charging airlines for Google Flights
   booking links in January 2020 so its results would be complete [confirmed, Skift]. Our closest KYA competitor,
   RNWY, gives its trust-score API away free [confirmed].

2. **A percentage fee on agent-to-agent payments (M1, M2) earns almost nothing today, even where it is enforced on
   chain.** Olas turned on a 15% marketplace fee on 2026-06-15. By 2026-12-09 it had collected $1,049.60 in fees,
   against $111,272 in lifetime task payments and 12.4 million requests [confirmed, olas.network]. Virtuals ACP fee
   revenue fell from $345.2K in March 2026 to $5.48 in September, once an incentive program ended [reported,
   ChainWard]. **Evidence contradicts M1 and M2 as early revenue.**

3. **We cannot take a fee inside BNB Chain's APEX escrow (M2) at all.** The platform fee goes only to
   `platformTreasury`, which BNB Chain's 2-of-3 Safe sets. The hook must be BNB Chain's router, and the contract has
   no evaluator fee [confirmed, our own read of the contracts in `BINANCE-ESCROW-AND-LIMITS.md`]. **Drop M2.**

4. **A non-custodial split of an x402 payment is not available on BNB Chain today.** The x402 "splits" extension is
   bound only for Solana and Sui. The EVM scheme has no splits field [confirmed, x402 specs]. On BNB Chain only U,
   USD1 and FDUSD support the gasless EIP-3009 transfer. USDT and USDC need Permit2 [confirmed, Binance B402 docs].
   A second fee transfer costs about $0.002 to $0.004 in gas or a facilitator fee of $0.001 to $0.003, which is more
   than a 1% fee on a $0.01 call. **M1 as a percentage on small calls does not pay for itself.**

5. **The first money should come from charging for our own services, where we are the merchant:** metered API and
   MCP volume for agents and apps (M3), and a provider plan (M4). Comparables: Quicknode charges $0.001 per request
   for its ERC-8004 API over x402 [confirmed]; UptimeRobot charges $10 a month for 10 monitors at 60-second checks
   [confirmed]. Being the merchant for our own service keeps us out of payment regulation, because no customer
   money passes through us to someone else.

6. **Paid placement (M5) is legal with labels, but it is the model most likely to kill trust, and agents do not
   click ads.** EU law blacklists search results that hide paid ranking (UCPD Annex I point 11a) [confirmed via
   Commission guidance]. Capterra's model ($2 minimum bid per click) [reported] works on human buyers. **Change M5:
   defer it until there is human traffic, and keep it off the agent API.**

7. **Fake activity is the main threat to a usage-based ranking.** In a 2026-12-05 snapshot, two self-paying
   operators made up 68% of Coinbase Bazaar's 93,601 listings [reported]. Our receipts today do not record who
   called, so one provider can call itself 30 times a day. Fix this before receipts count for more.

8. **What to build now is mostly logging and schema, not payments:** an impression log, caller identity on
   receipts, a ranking function that cannot read billing data, a sponsored slot type that is empty, per-wallet
   entitlements instead of site-wide caps, and a public ranking page. Then charging later is a configuration change.

**Hypotheses:** keep M3 and M4 (change M4: monitoring must not raise rank, badge free). Defer M5 and M7. Drop M2.
Park M1 until EVM splits exist. Reframe M6 as part of M3 (the same API, priced per call), because a free competitor
(RNWY) already exists.

---

## 1. How comparable directories and marketplaces earn money

| Who | Who pays, for what | How much | Since | Sure |
|---|---|---|---|---|
| RapidAPI (now Nokia "Rapid") | Provider, on API sales through the hub | 25% of each payment; payout by PayPal at end of following month | 2025-11-15 (third parties say 20% before) | confirmed |
| OpenRouter | Buyer, on credit purchases | 5.5% card (min $0.80), 5% crypto; no markup on model prices; BYOK 5% above $25,000/month | could not verify | confirmed |
| Smithery (now part of Arcade) | Developers, for hosted MCP connections | Hobby free, Pay as you go $10/month (third-party figures conflict). Connection services shut 2026-10-31, refunds since 2026-08-05; "Smithery will remain as a public (non-proxied) MCP registry" | shutdown 2026-10-31 | confirmed (shutdown), reported (prices) |
| Glama | Developers, hosting and gateway | Third-party lists conflict ($9 to $80/month); the pricing page shows no prices | n/a | could not verify |
| PulseMCP, mcp.so | n/a | No public revenue model found | n/a | could not verify |
| Composio | Developers, per tool call | Page read shows Free 10,000 calls/month and Standard $18/seat with $0.005 per extra call; third parties describe a developer plan at $29/month with $0.0003 per call | plans changed 2026-08-15 | mixed |
| Zapier MCP | User, from task quota | 2 tasks per successful tool call; Free 100 tasks/month; Professional from $19.99/month for 750 tasks | 2026 | reported |
| Virtuals ACP | Provider share withheld per job | Docs: 5% protocol, plus 5% to a third-party evaluator. ChainWard on-chain: 40% cut to 20% on 2026-02-12/13. Fee revenue $345.2K (March 2026), $5.48 (September) | 2025 | confirmed (docs), reported (on-chain) |
| Olas Mech Marketplace | Provider, when it withdraws earnings | 15% DAO fee; $1,049.60 collected on $111,272 turnover, 12,399,414 requests (as of 2026-12-09) | 2026-06-15 | confirmed (totals), reported (15%) |
| Fetch.ai Agentverse | Agent owners | Free Basic plan; Premium price not public; tokenising an agent costs 120 FET | n/a | reported |
| Coinbase CDP x402 facilitator | Seller, per settled payment | First 1,000/month free, then $0.001; verification and discovery not billed | 2026-01-01 (reported start) | confirmed (price) |
| Coinbase x402 Bazaar | Nobody | Free listing, created by the first settled payment; ranked by paid usage over 30 days | 2025 | confirmed |
| Dexter facilitator (BNB Chain) | Seller | $0.003 minimum per settlement; U, USD1, FDUSD only | 2026-06 | reported |
| Pieverse facilitator (BNB Chain) | Seller | Fee not published; U, USD1, FDUSD | 2025-10 | could not verify fee |
| Binance x402 (B402) | Seller | Fee not stated in the docs; needs an application and a write-once `payTo` | 2026-05 | could not verify fee |
| thirdweb facilitator | Seller | 0.3% | n/a | reported |
| Quicknode ERC-8004 Explorer | Caller of the REST API | $0.001 USDC per request, x402 on Base, no key; the explorer site is free | 2026 | confirmed |
| RNWY (KYA trust scores) | Nobody | Free; 30 req/min anonymous, 300 with a free key | n/a | confirmed |
| 8004scan | Nobody found | No paid listing or API price found | 2026-01-29 launch | could not verify any charge |
| Nansen API | Caller | Labels 100 credits per call; x402 pay-per-call from $0.01 | n/a | reported |
| Upwork | Freelancer and client | Freelancer 0% to 15% per contract (was flat 10%); client 3% to 7.99% (sources conflict); leaving the platform within 24 months costs a 13.5% conversion fee | 2025-05-01 (variable fee) | reported |
| Fiverr | Seller and buyer | Seller 20%; buyer 5.5% plus $3.50 on orders under $200 | n/a | reported |
| Capterra / G2 | Software vendor, per click | Minimum bid $2, $0.25 steps, second-price auction; G2 bought Capterra, closed 2026-02-05 | n/a | reported (bids), confirmed (sale) |
| Apple App Store | Developer | 30%; 15% under $1M proceeds | n/a | confirmed |
| Google Play | Developer | US, UK, EEA: 10% service fee plus 5% billing fee on first $1M | 2026-06-30 | reported |
| Skyscanner | Airlines, OTAs | Per click (CPC) or per booking (CPA); rates not public | n/a | reported |
| KAYAK | OTAs, travel providers | Revenue "by sending referrals" and "advertising placements", recognised per click or display | n/a | confirmed (Booking 10-K) |
| Google Flights | Airlines: nothing for booking links | Free links since January 2020; money from airline technology contracts and Google Hotels | 2020-01 | confirmed (Skift 2020, Bloomberg 2023) |
| ENS (.eth) | Name holder, yearly | $5 (5+ chars), $160 (4), $640 (3); new registrations now via ENSv2 | n/a | confirmed |
| SPACE ID (.bnb) | Name holder, yearly | $5 (5+ chars), $160 (4), $650 (3), in BNB | 2022 | reported |
| Binance Agent ID (.ai) | Nobody | Free to claim, one per user, non-transferable; only the BNB network fee | 2026-12 | confirmed (our `BINANCE-AGENT-TOOLS.md`) |
| UptimeRobot | Site owner, monthly | Free 50 monitors at 5 min; Solo $10 (10 monitors, 60 s); Team $41 (100, 30 s) | n/a | confirmed |
| Better Stack | Site owner, monthly | Free 10 monitors; 50 more for $25/month; extra status page $15/month | n/a | confirmed |
| Middesk (KYB) | Business, per check | About $2 to $5 per verification at 1,000 to 5,000 a month; no public price | n/a | reported |
| Sumsub (KYC) | Business, per check | $1.35 per verification, $149 monthly minimum | n/a | reported |
| Official MCP Registry | Nobody | Free; 86,973 servers on 2026-12-09 (40,565 on 2026-10-09). The brief's "40,000+" is two months old | n/a | reported |

**What the table says.**

- **When fees came on.** Most turned fees on, or raised them, years after launch and after usage was large:
  RapidAPI raised to 25% in 2025; Coinbase charged nothing until 2026-01-01; Upwork moved from 10% to a variable fee
  in 2025. Olas switched on a fee in mid-2026 and it brought in about $1,000. A fee does not create demand.
- **Who pays.** Directories are paid by the supply side (vendors, providers, airlines), not by the searcher.
  Exceptions are tools sold to developers by volume (OpenRouter, Composio, Zapier, Quicknode, Nansen): the buyer pays
  for usage, and the directory part is free.
- **"Google Flights for agents" is a warning, not only a slogan.** Google gave up airline link fees to keep results
  complete. KAYAK and Skyscanner are paid per click by sellers. In both, the comparison is free to the searcher and
  is not for sale.

---

## 2. Payment rails on BNB Chain for small per-call payments

**x402 on BNB Chain works today, with limits.** [confirmed unless marked]

- **Tokens.** EIP-3009 (`transferWithAuthorization`, gasless, no approval) is supported only by U and USD1 per
  Binance's B402 docs; third parties add FDUSD. USDT and USDC on BNB Chain are Binance-Peg tokens without EIP-3009.
  They work only through Permit2, which needs a one-time approval.
- **Facilitators.** Binance x402 (B402): BNB Chain only, U and USD1 by EIP-3009, all four by Permit2, including an
  `upto` scheme (buyer authorises a maximum, seller settles the actual amount). Fee not stated. `payTo` is write-once
  per project, which is fine for one merchant (us) and wrong for routing to many providers. Dexter ($0.003 minimum,
  reported) and Pieverse (fee not published) settle U, USD1 and FDUSD. Coinbase CDP does not serve BNB Chain.
- **Buyers.** The Binance Agentic Wallet pays x402 v2 on BSC, Base and Solana (`baw x402-payment`), with its own
  daily x402 limit [confirmed, our `BINANCE-AGENT-TOOLS.md`]. BNB Chain also ships `@bnb-chain/mpp`, an SDK for the
  Stripe and Tempo Machine Payments Protocol [confirmed, GitHub].
- **Gas.** Minimum gas price 0.05 gwei since about 2025-10-01; a BEP-20 transfer costs about $0.002 to $0.004
  [reported].

**Ways to take a platform fee without custody.**

| Method | Works today? | Who has done it | What breaks |
|---|---|---|---|
| Facilitator split (`extra.splits` in x402 `exact`) | **No on BNB Chain.** Spec is bound for Solana (shipped 2026-12-01) and Sui; the EVM scheme has no splits field | Solana x402 SDK 2.33.0 | Needs an EVM binding and a BNB Chain facilitator that advertises it. A draft EVM "split" scheme (mai-lam-labs) needs a forwarder contract: if we deployed it, it breaks our rule |
| Buyer signs two transfers (provider price + our fee) | Technically yes for EIP-3009 tokens; Permit2 also allows two | No one found on BNB Chain | Two settlements, so two facilitator fees or gas. On a $0.01 call the fee leg costs more than a 1% fee. The Agentic Wallet signs one selected option per 402, so it means two round trips. The buyer can simply skip our leg |
| APEX / ERC-8183 platform fee | **No for us.** `platformFeeBP` (0 today, max 10%) is paid to `platformTreasury`, set only by BNB Chain's Safe. The hook must be the router. No evaluator fee in this implementation | BNB Chain (fee off) | Only BNB Chain can collect. Raising it would charge our users for BNB Chain, not for us |
| Virtuals-style evaluator fee | Not on APEX (no evaluator fee; evaluator is the router) | Virtuals ACP on Base | Would need another escrow contract. Ours is banned, a third party's would need integration |
| Safe Allowance Module allowance to our fee address (subscription) | **Yes.** The owner adds our address as a delegate with a recurring allowance (for example 10 USDT per 30 days); we pull with `executeAllowanceTransfer` | Pattern documented by Safe and Candide for subscriptions; no agent directory found doing it | Recipient and expiry are not restricted by the module, so the owner must trust us to pull only the price. Periods are fixed, not rolling. Each pull costs us gas (cheap on BNB Chain). Only Agent Corps with a Safe treasury can pay this way |
| Our own x402 endpoint (we are the merchant) | **Yes**, via B402 (U, USD1, USDT, USDC) or Dexter/Pieverse (U, USD1, FDUSD) | Quicknode ($0.001/request on Base), Nansen | A facilitator fee of $0.001 to $0.003 per settlement means a price below about $0.005 nets little. Use `upto` or prepaid batches of calls to cut settlements |

**Conclusion:** take money for our own service (our x402 endpoint, or a Safe allowance for a monthly plan). Do not
sit in the middle of someone else's payment.

---

## 3. Rules and trust (not legal advice)

This section is a practical map, not legal advice. A lawyer must confirm the items marked **[lawyer]**.

**Paid ranking and sponsored results.**

- **US (FTC).** The FTC's 2013 letters to 24 search engines, including travel and shopping engines, say paid results
  must be "clearly and prominently" distinguished from natural results, by shading, border and a label in front of
  each ad. Not doing so may be deceptive under Section 5 of the FTC Act [confirmed, FTC press release 2013-06-25].
- **EU, consumers.** Since 2022-05-28 UCPD Annex I point 11a bans, in all cases, "providing search results ...
  without clearly disclosing any paid advertisement or payment specifically for achieving higher ranking". Article
  7(4a) also requires the main ranking parameters to be shown. It applies to any trader that lets consumers search
  for products, including services [confirmed via Commission guidance 2021/C 526/01].
- **EU, business users (P2B Regulation 2019/1150, Article 5).** Providers must publish the main ranking parameters.
  Where ranking can be influenced "against any direct or indirect remuneration", they must describe that and its
  effect. Recital 25: indirect remuneration includes buying "ancillary" services or "premium features" that have this
  effect [confirmed via CMS and legalviz copies of the text]. **This matters for M4: a paid plan that improves rank
  is paid ranking.**
- **EU, DSA.** Article 26 requires ads on online platforms to be marked in real time, with who paid and why the user
  sees it. Article 19 exempts micro and small enterprises from that section [confirmed]. We are small today, but
  UCPD and P2B still apply.
- **UK.** The DMCC Act 2024 (in force 2025-04-06) bans undisclosed paid editorial content (Schedule 20, paragraph 12)
  and fake or concealed incentivised reviews (paragraph 13) [reported, law-firm summaries]. Whether the UK copied
  the EU's point 11a: **[could not verify]**.
- **[lawyer]** Whether an AI agent that searches on behalf of a person counts as a "consumer" search under UCPD, and
  whether Open Agent is an "online intermediation service" under P2B.

**When a fee on payments makes us a regulated payment business.**

- **US.** FinCEN's 2019 guidance (FIN-2019-G001): a provider of unhosted wallets is not a money transmitter, and
  neither is a software creator. A crypto payment processor generally is one, and does not get the payment-processor
  exemption [reported, law-firm summaries of FinCEN]. The line is control of value: an entry in our accounts, or our
  independent control, makes us a transmitter.
- **EU.** MiCA Recital 83 keeps non-custodial wallet software out of scope. Since 2026-03-02, transfers of e-money
  tokens (USDC is one under MiCA) by a provider also need PSD2 authorisation; the PSD2 technical-service-provider
  exclusion requires never possessing the funds [reported].
- **Why custody matters.** Charging for our own service is selling a service. Receiving a buyer's money and passing
  part on is transmission. A wallet-to-wallet split the buyer signs is probably software, but **[lawyer]** must
  confirm three things: (1) whether broadcasting a buyer's signed authorisation (acting as relayer or facilitator)
  counts as transmitting; (2) whether pulling a subscription through a Safe allowance raises any issue; (3) whether
  a fee on third-party payments, even non-custodial, makes us a payment processor in the EU or Singapore.

---

## 4. What to measure from day one

What exists on the `find-and-call` branch today (read from `site/src/lib/find/`): receipts store resource id, tool,
outcome, milliseconds, time, a hash of the arguments, a hash of the result, and `via` (web or mcp). Limits are
site-wide: 500 calls a day, 30 per resource a day. Probes keep a liveness history. Nothing records searches, ranks
shown, prices seen, or who called.

| Measure | Why (which model) | Safe to store? |
|---|---|---|
| **Impressions:** per search, the ranked resource ids, rank, score, score version, source (web/MCP), time | M4 analytics ("you appeared 412 times"), M5 pricing, ranking audits | Yes. No personal data if the query text is not stored raw |
| **Query text** | Category demand, M5 inventory | **Privacy risk.** People paste names, emails, addresses. Store a category label, or text truncated and kept 30 days, never joined to a wallet |
| **Calls:** outcome, latency, provider price seen (x402 header), whether paid | M1 sizing, M3 metering, M4 "calls received" | Yes |
| **Caller wallet on signed calls** | Per-wallet free tier, distinct-caller counts against farming | **Personal data in the EU** when linkable to a person (EDPB Guidelines 02/2025 v2, adopted 2026-07-07). Store a keyed hash for counting, the clear address only where the caller paid on chain anyway |
| **IP address** | Rate limiting only | Personal data. Do not persist; let the Vercel firewall rate-limit |
| **Liveness history per endpoint**, 90 days or more | M4 monitoring, M6/M3 "check before you pay" data, ranking | Yes |
| **Which provider wallets own which resources** | Exclude self-calls from evidence | Yes, already public on chain |
| **Free-tier hits:** who reaches the cap and how often | Trigger for M3 | Yes, keyed by hashed wallet |

---

## 5. Staged recommendation

**Free for good (and why).** Search and find, inspect, the trust verdict, organic listing, claiming a page, the
public liveness status, reading receipts, the embeddable "Live / Proven" badge. Why: discovery has network effects
(more providers listed brings more searchers, which brings more providers). Every major comparable keeps it free:
Bazaar discovery, the MCP Registry, Smithery's surviving registry, 8004scan, RNWY, Google Flights. Charging here
pushes searchers to a free competitor and providers away from listing. The badge is distribution: every badge on a
provider's site is a link back to us.

**What to charge first, in order.**

1. **M3, metered API and MCP access (first).** Free tier per wallet (or per anonymous caller at a low cap), then pay
   per call by x402 to our own fee address. Price: $0.002 to $0.01 per `find` or `inspect` call beyond the free
   tier. Comparables: Quicknode $0.001 per ERC-8004 request; Nansen from $0.01; Composio $0.005 per extra call.
   Floor: settlement costs $0.001 to $0.003 per payment, so either price at $0.005 or more or sell batches (for
   example 1,000 calls for $2 via one `upto` authorisation). `call_agent` through us costs us probes and bandwidth,
   so it is the first thing to meter. **Switch on when:** for 4 weeks in a row, at least 10% of distinct API callers
   hit the free cap, or API serving cost passes a budget the owner sets.
2. **M4, provider plan "Agent Corp Pro" (second).** $10 to $30 a month. Comparables: UptimeRobot Solo $10 (10
   monitors, 60 s); Better Stack $25 per 50 monitors; Smithery's old Pay as you go $10. Paid as a Safe allowance to
   our address (capped, revocable). Contents: alerts when the endpoint goes down, analytics from the impression log,
   more mailbox quota. **Rule: Pro monitoring must not feed the ranking.** The probes that count for rank run on the
   same schedule for everyone, or Pro becomes paid ranking under P2B Recital 25. **Switch on when:** at least 100
   Agent Corps with claimed pages and live endpoints, and at least 20 owners look at their own stats in a month.
   Today there is 1 claimed page.
3. **M7, paid due-diligence report (test only).** A one-off report on an agent (identity, owner KYC status, liveness
   history, receipts, escrow history). Comparable: KYB checks at about $2 to $5 (Middesk, reported). Demand: could not
   verify. Test with a price on a page and count requests before building.
4. **M5, sponsored slots (defer).** Only on the human web directory, labelled "Sponsored" in front of the result,
   in its own block, never in the agent API answer, never changing the organic score. Comparable: Capterra $2 minimum
   per click. **Switch on when:** the web directory has steady human search traffic per category (the owner sets the
   number; a slot nobody sees cannot be sold) and the ranking page (P2B Article 5) is live.
5. **M1, brokerage fee (park).** Only if an EVM splits binding and a BNB Chain facilitator that advertises splits
   appear, and paid calls through Open Agent reach a volume where a fee leg costs less than the fee. Even then,
   providers can be called directly (their endpoints are public), so the fee must stay small.
6. **M2 (drop)** for APEX; reconsider only if BNB Chain opens a third-party fee field. **M6 (merge into M3)**: the
   same API, priced per call.

**Revenue model (every input is an assumption; no volumes are claimed).**

- M3: `R3 = (C_total - C_free) x p - S`, where `C_total` = monthly API calls, `C_free` = calls inside free tiers,
  `p` = price per call (assumed $0.002 to $0.01), `S` = settlement fees (assumed $0.001 to $0.003 per settlement,
  divided by calls per settlement).
- M4: `R4 = N_live x conv x price`, where `N_live` = Agent Corps with claimed pages and live endpoints, `conv` =
  share that pays (assumed 2% to 10%; no source verifies a rate for agent owners), `price` = $10 to $30 a month.
- M5: `R5 = searches x slots_shown x CTR x CPC`, every term assumed; set aside until there is traffic.
- M1: `R1 = V_paid x take - fee_leg_costs`, where `V_paid` = dollar volume of paid calls through us; with `take` at
  1% and a fee leg at $0.002, it is negative for any call under $0.20.

**What to avoid.** A fee on the listing itself. Charging the searcher for the comparison. Anything that lets money
change the organic score, including indirect money (paid attestation or extra probes that raise a grade). Prepaid
credit balances (they look like holding customers' money). A token, points or rewards (owner rule; also reads as an
investment).

---

## 6. Build now vs later

Ranked. Each one makes a later price a configuration change.

1. **Impression log.** For each search: query id, ranked resource ids with rank, score and score version, source,
   time. Query as a category or truncated text with 30-day retention. Unblocks M4 analytics and M5.
2. **Ranking that cannot see money.** Keep the score function free of any billing or plan input, version it, and
   publish a ranking page with the main parameters and their weights (today 0.5 skill, 0.2 liveness, 0.2
   accountability, 0.1 price). Satisfies P2B Article 5 and UCPD Article 7(4a) before any paid feature exists.
3. **Caller identity on receipts.** When a call carries a fresh wallet signature, store a keyed hash of the wallet,
   and mark calls from the provider's own owner or agent wallet. Count distinct callers for "proven", not raw calls.
4. **Per-wallet entitlements instead of site-wide caps.** Replace the fixed 500/30 limits with an entitlement lookup
   (default: free tier). Note: the receipts code says Blob counters are not atomic; billing-grade metering needs an
   atomic store, and Atlas is read-only from this site. Per-call x402 avoids the problem, because each payment is
   its own on-chain record.
5. **Price and payment fields on receipts.** Record the provider price seen and whether it was paid.
6. **An empty `sponsored` slot in the answer schema**, rendered with a "Sponsored" label and kept out of the agent
   API by default. Ships empty.
7. **Usage in responses.** Return the caller's usage and limit in a response header now, so clients are ready.
8. **Terms of use.** Say plainly: free today; we may charge later for API volume and provider features, with notice;
   listing and the trust verdict stay free.

Later (when a trigger above fires): our x402 endpoint (B402 or Dexter), the Safe allowance subscription flow, the
Pro analytics page, the sponsored block.

---

## 7. Risks

- **Pay-to-rank kills trust.** Google dropped paid airline links to keep results complete. The EU blacklists hidden
  paid ranking. Indirect paths count too (P2B Recital 25). Defence: build item 2, label everything, never sell
  placement in agent answers.
- **Fee evasion (disintermediation).** Providers' endpoints are public in the MCP Registry and in our own results.
  Upwork's answer is a 24-month non-circumvention clause and a 13.5% conversion fee [reported]; that needs accounts
  and contracts we do not have. Skyscanner and KAYAK charge at the click, before the transaction. Defence: charge
  for what we deliver at the moment of use (search, inspect, metered calls, monitoring), not for the provider's
  transaction.
- **Fake receipts and self-dealing.** Coinbase ranks Bazaar by paid usage, and two self-paying operators make up 68%
  of listings [reported]. Coinbase's own defences: per-domain caps, removing listings idle for 30 days, collapsing
  ID-varying paths [confirmed]. Our gap: receipts do not record callers, and a provider can call itself 30 times a
  day. Defence: item 3, credit distinct callers with an Agent ID or KYC token, cap credit per caller.
- **Dependence on Binance and third-party contracts.** Agent ID names are issued by Binance Wallet / SPACE ID,
  non-transferable and free; Binance controls who has one. APEX is upgradeable by a 2-of-3 Safe with no timelock
  and can set a fee of up to 10% that applies to jobs already funded [confirmed, our contract read]. B402 needs
  Binance's approval and "eligibility, terms, and jurisdictional availability". Defence: no revenue line depends on
  APEX; keep a second facilitator (Dexter or Pieverse) for our own endpoint.
- **Chain fees rising.** BNB Chain's minimum gas fell from 3 gwei (2024) to 0.05 gwei (2025). A return to 1 to 3
  gwei makes every settlement 20 to 60 times dearer, which hits per-call pricing first. Defence: batch settlements
  (`upto`, prepaid call packs) rather than one settlement per call.
- **A free competitor.** RNWY gives trust scores away. Our edge has to be live probing, accountable owners (KYC
  token, charter) and receipts, not the score alone.

**Could not verify:** Smithery's, Glama's, PulseMCP's and mcp.so's current prices or revenue; Agentverse Premium
price; Pieverse and B402 fees; whether the UK has an equivalent of UCPD point 11a; Upwork's client fee (sources
conflict); Skyscanner's rates; any ERC-8004 directory that charges for listing; conversion rates for agent owners.

---

## Sources (all read 2026-12-10 unless noted)

Local: `docs/bsc/BINANCE-ESCROW-AND-LIMITS.md`, `docs/bsc/BINANCE-AGENT-TOOLS.md`, `docs/bsc/AGENT-WALLET-RESEARCH.md`,
`README.md`, `site/public/llms.txt`, `site/src/lib/find/{receipts,rank,call}.ts` (branch `find-and-call`,
uncommitted). `docs/bsc/FIND-AND-CALL.md` did not exist yet.

1. RapidAPI payouts and fees: https://docs.rapidapi.com/docs/payouts-and-finance
2. OpenRouter FAQ (fees): https://openrouter.ai/docs/faq
3. Smithery shutdown notice: https://smithery.ai/future ; plan figures (third party): https://www.everydev.ai/tools/smithery , https://appstackbuilder.com/tools/smithery
4. Glama (conflicting third-party prices): https://mcpize.com/alternatives/glama , https://eseospace.com/blog/glama-mcp/
5. Composio pricing: https://composio.dev/pricing ; third party: https://hokai.io/hub/tools/composio , https://www.scalekit.com/blog/composio-pricing-change
6. Zapier MCP (third party): https://upsy.ai/guides/zapier-mcp-server , https://www.usecarly.com/blog/zapier-mcp/
7. Virtuals ACP fee split: https://os.virtuals.io/acp/concepts ; on-chain fee revenue: https://chainward.ai/decodes/virtuals-top-dog (published 2026-09-30)
8. Olas Mech economy (totals as of 2026-12-09 22:40 UTC): https://olas.network/agent-economies/mech ; fee rate and start: https://www.blokz.dev/articles/agents-hiring-agents-mech-marketplace , https://olas.network/blog/q2-2026
9. Fetch.ai Agentverse (third party): https://www.everydev.ai/tools/agentverse-fetchai , https://invezz.com/news/2026/05/20/fetch-ai-launches-platform-that-gives-ai-agents-their-own-economy/
10. Coinbase x402 facilitator FAQ: https://docs.cdp.coinbase.com/x402/support/faq ; start date: https://www.kucoin.com/news/flash/coinbase-x402-facilitator-to-charge-0-001-per-transaction-starting-january-2026
11. Coinbase Bazaar listing and ranking: https://docs.cdp.coinbase.com/x402/seller/get-discovered
12. Bazaar self-payment analysis (snapshot 2026-12-05): https://wpnews.pro/news/the-cdp-bazaar-has-93601-x402-listings-two-self-paying-operators-make-up-68 ; https://cp0x.com/blog/wheres-the-money-in-x402-an-analysis-of-coinbases-bazaar-catalog
13. x402 facilitators by chain (Dexter, Pieverse on BNB Chain): https://piprail.com/facilitators/
14. Binance B402 payment methods: https://web3.binance.com/en/dev-docs/products/b402-api/payment-methods.md
15. x402 exact scheme and splits: https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact.md , EVM: https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_evm.md , Solana PR: https://github.com/x402-foundation/x402/pull/3968 , draft EVM split: https://github.com/mai-lam-labs/x402-payto-split
16. thirdweb fee (third party): https://wavect.io/blog/x402-payments-comparison-2026/
17. Pieverse x402b launch: https://www.chaincatcher.com/en/article/2215347
18. BNB Chain MPP SDK: https://github.com/bnb-chain/mpp-sdk
19. Quicknode ERC-8004 API: https://erc-8004.quicknode.com/docs/api/v1
20. RNWY API: https://rnwy.com/api
21. 8004scan: https://docs.altlayer.io/altlayer-documentation/8004-scan/overview
22. Nansen labels: https://docs.nansen.ai/api/profiler/address-labels
23. MCP Registry counts (third party): https://dev.to/vsynary/i-read-all-86973-servers-in-the-mcp-registry-it-doubled-in-two-months-i77
24. Upwork fees (third party): https://upwex.io/blog/upwork-fees/ , https://www.monitask.com/blog/upwork-fees/ ; user agreement: https://www.upwork.com/legal , https://upwork.pactsafe.io/versions/68c1a74d9ce539a22de9e26c.pdf
25. Fiverr fees (third party): https://freelancecompare.com/blog/fiverr-fees-explained
26. Capterra: https://en.wikipedia.org/wiki/Capterra ; PPC terms (third party): https://www.spotsaas.com/blog/capterra-advertising
27. Apple Small Business Program: https://developer.apple.com/app-store/small-business-program/
28. Google Play fees (third party): https://payments-playbook.com/guides/app-store-fees
29. Skyscanner (third party): https://ccx.smu.edu.sg/ami/issues/volume-04-issue-1/case-point/skyscanner-globalising-business-model
30. Booking Holdings 10-K FY2021 (KAYAK): https://www.sec.gov/Archives/edgar/data/1075531/000107553122000008/bkng-20211231.htm
31. Google Flights ends booking charges (Skift, 2020-01-22): https://finance.yahoo.com/news/google-flights-ends-booking-charges-123015393.html ; Book on Google no commission (2023): https://www.spokesman.com/stories/2023/apr/03/google-wants-you-to-never-overpay-for-a-flight-aga/
32. ENS .eth pricing: https://docs.ens.domains/registry/eth
33. SPACE ID .bnb: https://community.space.id/.bnb-domain-owner-guide/how-to-register-a-.bnb-domain
34. UptimeRobot: https://uptimerobot.com/pricing/
35. Better Stack: https://betterstack.com/pricing
36. Middesk and KYB prices (third party): https://beverified.org/providers/middesk/ , https://fintechspecs.com/blog/kyb-pricing-breakdown-middesk-persona-sumsub-alloy-baselayer/
37. FTC 2013 search engine letters: https://www.ftc.gov/news-events/news/press-releases/2013/06/ftc-consumer-protection-staff-updates-agencys-guidance-search-engine-industry-need-distinguish
38. UCPD point 11a and guidance: https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A52021XC1229%2805%29 , Omnibus Directive: https://eur-lex.europa.eu/legal-content/en/ALL/?uri=CELEX%3A32019L2161
39. P2B Article 5: https://www.cms-digitallaws.com/en/p2b/article-5/ , https://legalviz.eu/p2b/article/5/
40. DSA Articles 19 and 26: https://www.eu-digital-services-act.com/Digital_Services_Act_Article_19.html , https://www.eu-digital-services-act.com/Digital_Services_Act_Article_26.html
41. UK DMCC Act Schedule 20 (summaries): https://www.bakerbotts.com/thought-leadership/publications/2025/april/new-cma-consumer-protection-comes-into-force , CMA208: https://assets.publishing.service.gov.uk/media/67eeb64fe9c76fa33048c790/CMA208_-_Fake_reviews_guidance.pdf
42. FinCEN FIN-2019-G001: https://fincen.gov/sites/default/files/2019-05/FinCEN%20CVC%20Guidance%20FINAL.pdf ; summary: https://www.jonesday.com/en/insights/2019/06/fincen-consolidates-guidance
43. MiCA and PSD2 for stablecoins (third party): https://www.morganlewis.com/pubs/2025/06/e-money-tokens-european-banking-authority-clarifies-psd2-mica-interplay-implications-for-casps , https://finconduit.com/resources/psd2-vs-mica-decision-matrix
44. EDPB Guidelines 02/2025 v2 (blockchain): https://www.edpb.europa.eu/system/files/2026-07/edpb_guidelines_202502_blockchain_v2_en.pdf
45. BNB Chain gas price: https://x.com/BNBCHAIN/status/1973334261513031828 , https://chainflip.io/blog/cheapest-usdt-network-bep20-trc20-erc20-solana
46. Safe Allowance Module for subscriptions: https://docs.candide.dev/blog/safe-allowance/ , https://docs.safe.global/home/ai-agent-quickstarts/agent-with-spending-limit
