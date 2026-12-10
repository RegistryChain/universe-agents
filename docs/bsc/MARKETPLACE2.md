# Marketplace2

Marketplace2 lists paid HTTP APIs. A service is a host with one or more endpoints. The catalogue combines the public x402 Bazaar discovery list with Agent Corporations in our read-only ERC-8004 index on BNB Chain that declare x402 support. A declaration alone is not verification. Agent Corporations are grouped by agent and host, so their identities stay separate from Bazaar listings.

Catalogue data comes from the public x402 discovery list served by the Coinbase Developer Platform facilitator. Open Agent is not affiliated with Coinbase or the x402 Foundation. The page idea is inspired by agentic.market and x402scan.com; no code or data was taken from either site.

## Prices and request details

Every payment option shows its network, asset, raw integer amount, pay-to address and scheme. A known token's human amount uses its actual decimals. For BNB Chain, the server reads and caches `symbol()` and `decimals()` through the site's public client. It does not trust token metadata supplied by a seller.

For other supported networks, the small native-USDC table was checked against [Circle's contract list](https://developers.circle.com/stablecoins/usdc-contract-addresses) on 10 December 2026. It covers Ethereum, Base, Arbitrum, Avalanche, Polygon, Optimism and Solana. Their ERC-20 or Solana token amounts use six decimals, as documented in [Circle's USDC integration guidance](https://github.com/circlefin/skills/blob/master/plugins/circle/skills/use-usdc/SKILL.md). Testnet assets, bridged assets outside the BNB Chain allowlist and unknown contracts have no computed dollar price.

A dollar price requires a known dollar stablecoin, known decimals and the `exact` scheme. BNB Chain's existing USDT and USDC contract constants are the allowlist there. A token symbol alone never qualifies a contract. Other tokens can show a human amount without a dollar estimate. Variable `upto`, bundles and custom schemes do not become fixed per-call prices. Amount strings retain decimal precision; sorting uses a finite number no greater than JavaScript's safe integer maximum. A service's minimum and maximum cover its known exact payment options. Unknown prices sort last in either price direction.

Each allowed dollar stablecoin counts as 1.00. This is a catalogue convention, not a market quote. Use a price feed if non-dollar tokens become common.

Request parameters combine Bazaar's JSON Schema with its examples, including v1 schema-shaped input fields. Query, body, path and header parameters are shown when published. Checks do not fill these parameters. A service that validates input before asking for payment can answer an empty check with an error.

## What verified means

Verified means Open Agent asked the endpoint without paying and it answered with the payment demand the catalogue lists. It says nothing about the quality or safety of the service.

The checker accepts a v2 base64 `PAYMENT-REQUIRED` header or a v1 JSON body with `accepts`. At least one option must match network, token, recipient, integer amount and scheme. A readable but different demand is `changed`, with the observed options. An unreadable 402 is also `changed`, with a note. A successful non-402 response is `no-payment-asked`. Other HTTP statuses, network failures and timeouts are `down`. No observation means `unchecked`.

A seller's standalone check and an Agent Corporation with no listed payment options can report a readable demand as `verified`, with the note `valid x402 demand`. This confirms demand syntax, not a match against an earlier price. Live checks never pay, sign, send payment headers, send cookies or retain sessions. GET has no body; POST, PUT and PATCH send `{}`. Responses are capped at 256 KB and requests have an eight-second budget. The HTTP wrapper is separate from the MCP helper so it does not send MCP protocol headers. It rechecks each redirect target, with at most two redirects. The shared URL guard requires HTTPS and rejects private DNS answers. Its existing limit remains: DNS validation happens before fetch rather than being pinned to the connection.

Checks are reused for six hours in batch runs. A visitor's listed-endpoint check reuses evidence under two minutes old. Older evidence remains visible with its timestamp until checked again. A stored observation is compared again with the current listed options before reuse.

## Who gets paid

The pay-to addresses come from payment demands, not the seller's prose. The index badge is true only when there is at least one EVM recipient and every EVM recipient holds a Binance Account Bound token on BNB Chain. The same EVM address is checked on BNB Chain even if payment goes to another chain. Non-EVM recipients do not get a KYC assertion. Failed reads never award a badge.

The detail answer uses the latest stored demand when available. It checks recipient KYC and asks the existing Agent ID name lookup for names whose holders opted into a page. A linked Agent Corporation is shown only when the name's current holder matches the recipient. A name or KYC token is not an endorsement or a safety guarantee.

## Order and search

Agent Corporations first, then services with a verified endpoint, then those accepting BNB Chain, then by reported calls in 30 days.

Featured and used orders apply one diversity pass before paging. Each operator's first two services keep their position. Further services move to the end, preserving their relative order. Services sharing an EVM pay-to wallet belong to one operator, including transitive overlaps. Without an EVM recipient, the fallback is the host's last two labels. This rough fallback can group unrelated hosts under suffixes such as `co.uk` or `workers.dev`; use the Public Suffix List if operators start hiding behind them. Pages keep ordinary offset/limit pagination and the full count.

The diversity pass limits how much one operator can dominate results by paying itself. Reported calls come from the discovery list and are not checked by Open Agent. No payment, plan or sponsorship changes the order. Ranking reads only catalogue fields and never reads billing, plan or sponsorship data. The public rule is exported as `RANKING_RULE` from `site/src/lib/x402/ranking.ts`.

Other orders are price ascending, price descending and latest check. IDs break ties deterministically. Search matches the service name, host, description, tags and the 100 most frequent words from its endpoint descriptions. It is not an endpoints-wide search. Category facets ignore the selected category while keeping the network filter; network facets do the reverse.

Categories use first-match keyword rules over descriptions, tags and URLs, in this order: Travel (flight, hotel, booking), Trading (tokens, swaps, prices), Storage (files, IPFS), Social (social networks), Media (images, video, audio), Inference (LLMs, embeddings), Search (search, scraping, research), Infra (hosting, RPC, compute), Data (weather, analytics, news), then Other. These rules can misclassify mixed services. Replace them if the discovery list starts publishing categories.

## Refresh and limits

`GET` or `POST /api/x402/reindex` requires the exact `Authorization: Bearer <CRON_SECRET>` header. A missing `CRON_SECRET` always denies access. `site/vercel.json` schedules this route daily at 03:17 UTC. Vercel's project root is `site`. Its request limit is 300 seconds; the worker reserves time to save results. The route does not expose or log the secret.

The official discovery URL is `https://api.cdp.coinbase.com/platform/v2/x402/discovery/resources?limit=1000&offset=0`. Pages are fetched four at a time, with two retries per failed page. More than five percent failed pages aborts the build before any index write, keeping the previous catalogue. A partial crawl below that threshold reports its failed-page count. A changing upstream total is not a transactional snapshot. A 200,000-resource safety bound rejects growth beyond the current budget rather than silently truncating it. Each response is bounded to 24 MB. The user agent is `OpenAgent/0.1 (+https://openagent.ing)`.

Agent Corporations come from a bounded, cached read of the newest 20,000 visible BNB Chain records, using the directory's connection and index-hint pattern. The read checks registration metadata for `x402Support`, `x402support` or a service named `x402`. Its HTTPS service endpoints begin with no price and a declaration note. Older declarations outside this pool are not covered. MongoDB is read-only.

Services retain the most-used 300 endpoints each while `endpointCount` records the full count. After saving the index, the worker checks retained endpoints in this order: BNB Chain options, Agent Corporations, then the most-used endpoint of each service in reported-use order. It checks at most 600, eight at a time and at most two per original host, stopping before the remaining budget runs out. This priority order can consume a run before later groups are reached. Checks on an Agent Corporation populate its observed options and prices. Prior stored index evidence is carried forward for endpoints not checked in this run. `X402_CHECKS=off` disables batch and visitor checks.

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

## Tests and scope

From `site/`, run `./node_modules/.bin/tsc --noEmit` and `./node_modules/.bin/vitest run`. The x402 tests mock Blob, chain and endpoint requests. `X402_LIVE=1 ./node_modules/.bin/vitest run src/lib/x402/live.test.ts` opts into one real discovery-page read. `X402_MEASURE_FILE=<local-crawl-json>` optionally measures a saved official crawl and reads BNB token metadata without writing Blob.

Paying from the page, on-chain payment activity and an endpoints-wide search are not built. The service is a discovery and unpaid demand-checking tool.
