# Marketplace2

Marketplace2 lists paid HTTP APIs. A Bazaar service is a host with one or more endpoints. Each Agent Corporation is one service, keyed only by its agent ID, with its permitted endpoints inside. The catalogue combines the public x402 Bazaar discovery list with Agent Corporations in our read-only ERC-8004 index on BNB Chain that declare x402 support. A declaration alone is not verification. Agent Corporation identities stay separate from Bazaar listings even when they share endpoints.

Catalogue data comes from the public x402 discovery list served by the Coinbase Developer Platform facilitator. Open Agent is not affiliated with Coinbase or the x402 Foundation. The page idea is inspired by agentic.market and x402scan.com; no code or data was taken from either site.

## V2 interface and deployment

The `find-and-call` branch serves the revised marketplace at `https://v2.openagent.ing`, separately from `main` at `https://openagent.ing`. The v2 project sets `OPENAGENT_V2=1` and `SITE_URL=https://v2.openagent.ing`; the flag opens the agents marketplace at `/` and uses a shorter marketplace navigation. Scheduled checks run in the v2 project's production environment.

V2 shares the catalogue and probe storage but has its own call ledger (`FIND_RECEIPT_PREFIX=calls-v2`) and caller-hashing key. Existing preview receipts remain under `calls/`; their caller identities and quotas are not combined with v2's new key. Keep both the v2 prefix and key stable across deployments. Anonymous and signed call evidence starts fresh on v2.

`/marketplace` separates callable resources from the full identity index (`?view=all`). `/marketplace2` leads with search, categories and service descriptions beside price, network and check status. Endpoint request details, payment recipients and verification methodology are available through disclosures. `/ranking` explains the score components before the detailed formula. Prices and evidence remain backed by the existing APIs.

The December 2026 interface review compared agentic.market's capability/price hierarchy with x402scan's readable descriptions and explicit actions. Open Agent does not display payment-volume charts without its own supporting data, and the paid API page does not initiate payments.

## Prices and request details

Every payment option shows its network, asset, raw integer amount, pay-to address and scheme. A known token's human amount uses its actual decimals. For BNB Chain, the server reads and caches `symbol()` and `decimals()` through the site's public client. It does not trust token metadata supplied by a seller.

For other supported networks, the small native-USDC table was checked against [Circle's contract list](https://developers.circle.com/stablecoins/usdc-contract-addresses) on 10 December 2026. It covers Ethereum, Base, Arbitrum, Avalanche, Polygon, Optimism and Solana. Their ERC-20 or Solana token amounts use six decimals, as documented in [Circle's USDC integration guidance](https://github.com/circlefin/skills/blob/master/plugins/circle/skills/use-usdc/SKILL.md). Testnet assets, bridged assets outside the BNB Chain allowlist and unknown contracts have no computed dollar price.

A dollar price requires a known dollar stablecoin, known decimals and the `exact` scheme. BNB Chain's existing USDT and USDC contract constants are the allowlist there. A token symbol alone never qualifies a contract. Other tokens can show a human amount without a dollar estimate. Variable `upto`, bundles and custom schemes do not become fixed per-call prices. Amount strings retain decimal precision; sorting uses a finite number no greater than JavaScript's safe integer maximum. A service's minimum and maximum cover its known exact payment options. Unknown prices sort last in either price direction.

The list prints dollar prices as `$0.01` and ranges as `$0.001 to $1`. The API uses `currency: USD`. Prices are per call in US-dollar stablecoins, as asked by the service. Detail rows keep the actual amount and token. Different tokens are separate options even on the same network at the same price.

Each allowed dollar stablecoin counts as 1.00. This is a catalogue convention, not a market quote. Use a price feed if non-dollar tokens become common.

Request parameters combine Bazaar's JSON Schema with its examples, including v1 schema-shaped input fields. Query, body, path and header parameters are shown when published. Checks do not fill these parameters. A service that validates input before asking for payment can answer an empty check with an error.

## What verified means

Verified means Open Agent asked the endpoint without paying and it answered with the payment demand the catalogue lists. It says nothing about the quality or safety of the service.

The checker accepts a v2 base64 `PAYMENT-REQUIRED` header or a v1 JSON body with `accepts`. At least one option must match network, token, recipient, integer amount and scheme. A readable but different demand is `changed`, with the observed options. An unreadable 402 is also `changed`, with a note. A successful non-402 response is `no-payment-asked`. Other HTTP statuses, network failures and timeouts are `down`. No observation means `unchecked`.

A seller's standalone check and an Agent Corporation with no listed payment options can report a readable demand as `verified`, with the note `valid x402 demand`. This confirms demand syntax, not a match against an earlier price. Live checks never pay, sign, send payment headers, send cookies or retain sessions. GET has no body; POST, PUT and PATCH send `{}`. Responses are capped at 256 KB and requests have an eight-second budget. The HTTP wrapper is separate from the MCP helper so it does not send MCP protocol headers. It rechecks each redirect target, with at most two redirects. The shared URL guard requires HTTPS and rejects private DNS answers. Its existing limit remains: DNS validation happens before fetch rather than being pinned to the connection.

Batch checks reuse evidence younger than 24 hours. On-demand listed-endpoint checks reuse evidence younger than two minutes. Older evidence remains visible with its timestamp until checked again. A stored observation is compared again with the current listed options before reuse.

## Who gets paid

The pay-to addresses come from payment demands, not the seller's prose. The index badge is true only when there is at least one EVM recipient and every EVM recipient holds a Binance Account Bound token on BNB Chain. The same EVM address is checked on BNB Chain even if payment goes to another chain. Non-EVM recipients do not get a KYC assertion. Failed reads never award a badge.

The detail answer uses the latest stored demand when available. It checks recipient KYC and asks the existing Agent ID name lookup for names whose holders opted into a page. A linked Agent Corporation is shown only when the name's current holder matches the recipient. A name or KYC token is not an endorsement or a safety guarantee.

## Order and search

Services with an endpoint verified live come first: Agent Corporations, then services that accept BNB Chain, then the rest. Unverified services follow by reported calls. Each operator's first two services keep their place and its others go to the end. No payment, plan or sponsorship changes the order.

Featured and used orders apply one diversity pass before paging. Each operator's first two services keep their position. Further services move to the end, preserving their relative order. Services sharing an EVM pay-to wallet belong to one operator, including transitive overlaps. Without an EVM recipient, the fallback is the host's last two labels. This rough fallback can group unrelated hosts under suffixes such as `co.uk` or `workers.dev`; use the Public Suffix List if operators start hiding behind them. Pages keep ordinary offset/limit pagination and the full count.

The diversity pass limits how much one operator can dominate results by paying itself. Reported calls come from the discovery list and are not checked by Open Agent. No payment, plan or sponsorship changes the order. Ranking reads only catalogue fields and never reads billing, plan or sponsorship data. The public rule is exported as `RANKING_RULE` from `site/src/lib/x402/ranking.ts`.

Other orders are price ascending, price descending and latest check. IDs break ties deterministically. Search matches the service name, host, description, tags and the 100 most frequent words from its endpoint descriptions. It is not an endpoints-wide search. Category facets ignore the selected category while keeping the network filter; network facets do the reverse.

Categories use whole-word keyword matches on the service name, its most frequent endpoint description, and its own tags. Endpoint URLs do not contribute. A category needs at least two different keyword hits in the prose, or one hit in the tags. Repeating one word does not qualify. The first qualifying category wins in this order: Travel, Trading, Storage, Social, Media, Inference, Search, Infra, Data. Otherwise the category is Other. Broad triggers such as booking, token, price, crypto, stock, upload, bucket, model, completion, reasoning, lookup and research were removed after reviewing the 20 largest services per category in the official crawl. There are no prefix matches such as `transcri*` or `monitor*`. Wallet analytics belongs to Data. Mixed-purpose hosts can still have several categories of endpoints; the catalogue gives each host one category.

Desktop filters have Category, Network and Sort in one row, chips below, and the server's exported ranking rule below the chips. `declared=1` selects only Agent Corporations without confirmation. They are excluded by default. `confirmed` means a listed option has a computed dollar price or an endpoint returned a readable live payment demand, including a demand whose token is unknown. A declaration alone does not confirm a service. Declared rows say `Declares x402 · not confirmed`; confirmed rows with unknown prices still say `Price not readable`.

The four stat tiles are followed by `<agentCorpsConfirmed> Agent Corporations with a confirmed price · <agentCorpsDeclared> declare x402 without one.` The API keeps `agentCorps` as the sum. The legend explains: Declared, not confirmed = an Agent Corporation whose registration says it takes x402 payments, but no endpoint answered with a payment demand when Open Agent asked.

## Network names and payment variants

Service networks, network facet keys and pay-to networks contain display names. Payment options retain the protocol ID plus `networkName`. The network filter accepts the display name or protocol ID. The shared name table serves both the API and screens. Existing short display names such as BNB Chain and Base remain.

The following additions were verified on 10 December 2026 against the public [ethereum-lists/chains registry distributed by chainid.network](https://chainid.network/chains.json). This source confirmed every entry in the table. IDs outside the verified table retain their original text, including non-EVM IDs the EVM registry cannot confirm.

| Network ID | Registry name |
| --- | --- |
| `eip155:11142220` | Celo Sepolia Testnet |
| `eip155:1187947933` | SKALE Base |
| `eip155:130` | Unichain |
| `eip155:1329` | Sei Network |
| `eip155:143` | Monad |
| `eip155:146` | Sonic Mainnet |
| `eip155:1776` | Injective |
| `eip155:1868` | Soneium |
| `eip155:196` | X Layer Mainnet |
| `eip155:24101` | Incentiv Mainnet |
| `eip155:42220` | Celo Mainnet |
| `eip155:42793` | Etherlink Mainnet |
| `eip155:4326` | MegaETH Mainnet |
| `eip155:4663` | Robinhood Chain |
| `eip155:46630` | Robinhood Chain Testnet |
| `eip155:480` | World Chain |
| `eip155:50` | XDC Network |
| `eip155:5042` | Arc |
| `eip155:5042002` | Arc Network Testnet |
| `eip155:57073` | Ink |
| `eip155:8217` | Kaia Mainnet |
| `eip155:999` | Wanchain Testnet |

The registry currently calls `eip155:999` Wanchain Testnet. The name table follows the registry, not seller text.

The apparent duplicate `0.01 U on BNB Chain` on CoinMarketCap's `/x402/v1/dex/search` is two exact schemes with different `extra.assetTransferMethod`: `permit2-exact` (with a spender address) and `eip3009`. Both remain, with `PayOption.note` labels `Transfer: Permit2` and `Transfer: EIP-3009`. Other scheme or signing-setup differences remain separate and are labelled. Identical normalized demands are deduplicated, ignoring only discovery IDs and price-breakdown metadata. The detail table prints notes and never groups different tokens into one row.

## Refresh and limits

`GET` or `POST /api/x402/reindex` requires the exact `Authorization: Bearer <CRON_SECRET>` header. A missing `CRON_SECRET` always denies access. `site/vercel.json` schedules this route every six hours at 00:17, 06:17, 12:17 and 18:17 UTC. Vercel's project root is `site`. Its request limit is 300 seconds; the worker reserves time to save results. The route does not expose or log the secret.

The official discovery URL is `https://api.cdp.coinbase.com/platform/v2/x402/discovery/resources?limit=1000&offset=0`. Pages are fetched four at a time, with two retries per failed page. More than five percent failed pages aborts the build before any index write, keeping the previous catalogue. A partial crawl below that threshold reports its failed-page count. A changing upstream total is not a transactional snapshot. A 200,000-resource safety bound rejects growth beyond the current budget rather than silently truncating it. Each response is bounded to 24 MB. The user agent is `OpenAgent/0.1 (+https://openagent.ing)`.

Agent Corporations come from a bounded, cached read of the newest 20,000 visible BNB Chain records, using the directory's connection and index-hint pattern. The read checks registration metadata for `x402Support`, `x402support` or a service named `x402`. Only HTTPS endpoints of services named x402, MCP, A2A, api or web (case-insensitive) are kept. Social and code hosts, including their subdomains, are excluded: t.me, telegram.org, discord.com, discord.gg, x.com, twitter.com, github.com, linkedin.com, youtube.com, medium.com, facebook.com, instagram.com and reddit.com. Eligible endpoints begin with no price and a declaration note. Registrations without an eligible API endpoint remain declared-only rows with zero endpoints. They do not gain a social host or a fabricated API. Older declarations outside this pool are not covered. MongoDB is read-only.

Services retain the most-used 300 endpoints each while `endpointCount` records the full count. After saving the index, the worker checks breadth first: one most-used endpoint per service, ordered by Agent Corporations, then services accepting BNB Chain, then the rest by reported calls. Only after that round finishes does it check second endpoints, then later endpoints. Checks younger than 24 hours count toward each service's completed rounds, so later runs advance to services without a fresh check. A run checks at most 2,000 endpoints, 16 at a time, at most two per original host, and stops when less than ten seconds remain in its checking budget. Shared endpoints are checked once. Checks on an Agent Corporation populate its observed options and prices. Prior stored index evidence is carried forward for endpoints not checked in this run. `X402_CHECKS=off` disables batch and visitor checks.

All API answers use `Cache-Control: no-store`. Read routes share a 30-per-minute visitor limit. Verify and seller-check routes share a six-per-minute limit. The first forwarded IP entry identifies a visitor. These in-memory counters are per instance; move to Vercel Firewall rate limits before production.

## Stored data

The existing private Vercel Blob store holds:

- `x402/index/meta.json`: indexed time, counts, facets and KYC holder addresses.
- `x402/index/services.json`: compact service rows, frequent search words and EVM operator wallets. One server instance caches it for ten minutes.
- `x402/index/e-00.json` through `e-3f.json`: 64 hash shards of retained endpoints.
- `x402/check/<endpoint-id>.json`: version, last observation and the newest 20 status/time/latency history rows. Raw endpoint response text is returned to the requesting visitor but is not stored.

Index files use a separate bounded reader because the shared Blob reader caps data at 512 KB. The index reader caps each file at 32 MB. Files overwrite fixed paths. These writes are not transactional; use versioned snapshots if overlapping refreshes become necessary. The worker excludes concurrent reindex runs within one instance, not across instances. Standalone seller checks are not retained in the catalogue. No billing, plan, payment signature, session or private key is stored by this feature.

The API routes are `/api/x402/services`, `/api/x402/services/<id>`, `/api/x402/verify`, `/api/x402/check` and `/api/x402/reindex`. Verify accepts only a service ID and endpoint ID, resolving the URL from the index. It rejects a caller-supplied URL. Before an index exists, reads return 503 with `The catalogue is being built. Try again in a few minutes.`

## Measured on 10 December 2026

A read-only crawl fetched 48 pages with four workers in 20.45 seconds. The first page reported 47,828 resources; the moving list returned 47,816 items during the crawl. Parsing these items produced 3,789 host services and 47,816 endpoints. The per-service cap retained 41,158 endpoints. There were 606 resources accepting `eip155:56`. Compact `services.json` for this Bazaar-only snapshot is 4,484,896 bytes, including internal search words and operator wallets. Agent Corporation rows and later verification results change that size.

Live BNB Chain reads returned 18 decimals for all five observed token contracts:

| Symbol | Contract |
| --- | --- |
| USDT | `0x55d398326f99059fF775485246999027B3197955` |
| USDC | `0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d` |
| USD1 | `0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d` |
| U | `0xcE24439F2D9C6a2289F741120FE202248B666666` |
| LONG | `0x9eca8dedb4882bd694aea786c0cbe770e70d52e3` |

Only the existing USDT and USDC allowlist counts toward dollar sorting on BNB Chain. The sample also contains custom bundle schemes; the token amount is shown but is not labelled a fixed per-call dollar price. Measurements here are a development snapshot, not a promised live count. No Blob index was published during development.

## Category audit after the first real run

The preview originally reported 3,837 services, including 1,453 Trading and 179 Travel. A later read-only official crawl on 10 December 2026 gave 3,794 Bazaar host services. The following comparison applies the old and new rules to that same saved snapshot, so changes in the live feed do not distort it. It excludes the MongoDB Agent Corporation index. No Blob writes or endpoint checks were made for this audit.

| Category | Before | After |
| --- | ---: | ---: |
| Data | 302 | 216 |
| Search | 407 | 217 |
| Inference | 145 | 35 |
| Media | 130 | 110 |
| Infra | 118 | 100 |
| Social | 87 | 71 |
| Storage | 25 | 0 |
| Trading | 1,432 | 286 |
| Travel | 180 | 14 |
| Other | 968 | 2,745 |
| Total | 3,794 | 3,794 |

The audit printed the largest 20 rows in each category before and after. The stricter threshold leaves ambiguous services in Other. No service met the final Storage rule in this snapshot. Nansen moved from Trading to Data. The faucet and broad utility hosts no longer match Travel through incidental booking or flight text.

Network `eip155:999` is displayed as its raw id because more than one network uses that chain id. The manual "Check now" action reuses a check only when it is younger than two minutes; the scheduled batch still uses its 24-hour freshness window.

## Tests and scope

From `site/`, run `./node_modules/.bin/tsc --noEmit` and `./node_modules/.bin/vitest run`. The x402 tests mock Blob, chain and endpoint requests. `X402_LIVE=1 ./node_modules/.bin/vitest run src/lib/x402/live.test.ts` opts into one real discovery-page read. `X402_AUDIT=1 ./node_modules/.bin/vitest run src/lib/x402/live.test.ts` reads the full official feed, prints category counts, the largest 20 rows per category, network IDs and a raw duplicate payment demand. `X402_AUDIT_SAVE=<path>` saves that public snapshot; `X402_AUDIT_FILE=<path>` reuses it for comparisons. These opt-in tests never write Blob. `X402_MEASURE_FILE=<local-crawl-json>` optionally measures a saved official crawl and reads BNB token metadata without writing Blob.

Paying from the page, on-chain payment activity and an endpoints-wide search are not built. The service is a discovery and unpaid demand-checking tool.
