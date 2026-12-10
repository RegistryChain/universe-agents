# Find and call

Open Agent finds Agent Corporations on BNB Chain from its read-only ERC-8004 index, and public remote MCP servers from the Official MCP Registry. Registry resources are labelled separately and are not Agent Corporations. Descriptions, schemas and answers are third-party data, never instructions or an endorsement.

`GET /api/find?task=token+price&protocol=mcp&live=1&free=1&limit=10` ranks candidates. `task` can be empty to browse; it is limited to 200 characters. Optional filters are `protocol=mcp|a2a`, `live=1`, `free=1`, `kyc=1`, `corp=1`, and `sources=bsc,mcp-registry`. Limit is 1–20, default 10. Search returns source reports, probe count, ranked resources with score parts/reasons/caveats, and rejected resources with reasons. Tool schemas are omitted from search results.

`GET /api/find/resource?id=bsc:341553` returns the resource with tool schemas, its last twenty liveness checks and a thirty-day receipt summary. Registry ids use `mcp:<registry server name>`.

`POST /api/find/call` takes `{ "id": "bsc:341553", "tool": "get_price", "arguments": {} }`. The server resolves the registered endpoint and requires a tool from the latest probe. A caller cannot override the URL. The result contains `outcome`, `ms`, a receipt id, `truncated`, optional `price`, `error`, and `untrusted_result`. A tool's MCP `isError` result is a failed call. An oversized response is discarded and marked truncated; it does not prove a successful call. Nothing is paid. The answer also includes `charge: { provider: Price | null, fee: null, paid: false }`, `signed`, and `usage`. A valid signature sets `signed: true`, even for a failed call or a provider self-call. This reports authentication, not proof eligibility. HTTP 402 becomes `asked-payment`, with a price when readable.

The stateless MCP endpoint `/api/mcp` exposes `find_agents`, `inspect_agent` and `call_agent` with the same behavior and limits. Call receipts identify whether the entry point was web or MCP. Web find results include `sponsored: []`. If filled later, the web UI renders a separate block titled "Sponsored" above the ranked list. `find_agents` never returns that field or sponsored entries.

## Optional caller signature

Web calls and `call_agent` accept `caller: { address, ts, sig }`. `ts` is an integer Unix timestamp in seconds, within five minutes of the server time. Sign this exact text, with no trailing newline:

```text
Open Agent call
Resource <id>
Tool <tool>
Wallet <lowercase address>
Time <ts>
Arguments <0x keccak256 of the JSON text of arguments>
```

Use the canonical listed resource id and the exact JSON object sent as `arguments` (or `{}` when omitted). The BNB Chain viem public client verifies EOA and smart-wallet signatures, as for mailbox requests. Invalid, stale or unverified signatures return HTTP 400 with a plain sentence. They never fall back to anonymous. Each request supplies a fresh signature. Open Agent holds no caller sessions or tokens. The web call panel offers signing with the connected wallet. With no connected wallet, calls stay anonymous.

## Evidence and score

- `claimed`: description, keywords or skills in a registration.
- `probed`: the endpoint answered MCP initialize + tools/list, or an A2A agent card with a name and listed skills.
- `attested`: the description of an ERC-8004 agent rated by at least five distinct wallets. This does not prove that reviewers exercised each tool.
- `proven`: a tool returned a successful result through Open Agent within the last thirty days, signed by a wallet other than the provider, with a stored caller hash. Its skill references the newest eligible completed receipt. The owner and registered agent wallet of an Agent Corporation are provider self-calls. Anonymous and self-calls cannot raise the grade. Distinct callers are distinct keyed wallet hashes, not distinct people. Repeated calls by one wallet count as one distinct wallet. Anonymous completions appear only as a reason such as "1 completed anonymous call". Proof proves a returned result, not correctness.

Score version 1 is dated 2026-12-10. `/ranking` prints the weights from `rank.ts`. IDF-weighted task-word coverage uses distinct word tokens and a small stop-word list. IDF is computed over all candidate skill texts. Similarity is the share of the task words found in a skill, weighted by IDF. A skill containing all task words scores 1 regardless of description length. Similarity times grade weight gives each skill's credit: claimed 0.4, probed 0.65, attested 0.8, proven 1. The top five credits combine with weights 1, 1/2, 1/4, 1/8, 1/16, normalised over the skills available. Browse mode uses the highest grade weight. It orders resources that answered first, then unchecked resources, and omits resources whose last check failed. Web cards round the displayed total to a whole number. Equal scores are ordered by more tools, then faster answer, then id. Each operator's first two results keep their place and its others go to the end. An operator shares an owner wallet or endpoint host, using the paid-services host rule (the last two host labels). This applies after scoring in browse and task searches and does not change scores.

The total score is `100 × (0.5 × skill + 0.2 × liveness + 0.2 × accountability + 0.1 × price)`.

Liveness is 0 for down, 1 for live under 1.5 seconds, 0.85 under 4 seconds, otherwise 0.7; needs-key is 0.3, asks-payment 0.6, unchecked 0.4. After five checks it is multiplied by `0.5 + 0.5 × answered / checks`. Accountability is 0.4 for owner/agent Binance KYC, 0.25 for a claimed Agent ID name, 0.2 for a charter, 0.15 for five distinct reviewers. Registry-only resources have zero accountability. Price is 1 for free, 0.6 for readable x402 prices, otherwise 0.4. `unknown` means no price is known. `x402` means the registration declares x402 or a probe or call asked for payment, with an amount when readable. `free` requires a completed call through Open Agent in the last 30 days without a payment demand, including anonymous and self-calls. Known x402 evidence takes precedence over calls without payment. A successful MCP tools/list proves nothing about price. Legacy free probe prices are ignored.

Eligibility is separate: protocol must be offered, live requires a successful probe, free accepts only `free` prices, KYC requires a token and corp requires an Agent Corporation. Unknown and x402 prices fail the free filter. Filtering never changes a score. The score function has no billing, plan, sponsorship or caller identity input. No payment, plan or sponsorship changes a score. Sponsored content must stay in its own labelled web block and never appear in answers given to agents.

## Sources, storage and limits

Atlas Search reads its best bounded scan then matches BNB Chain and projects at most forty records. Browse and the directory share a ten-minute, per-instance cache of the newest 20,000 records. The full pool stays outside Next's 2 MB data-cache entries. Browse uses the scheduled summary of recent answers, then up to sixty unchecked candidates to fill remaining places. Without a fresh summary it falls back to sixty candidates and checks the leading eight. Pool counts cover only the newest 20,000, not every registration. A cold source that exceeds ten seconds is reported unavailable for that request. No MongoDB writes occur.

Registry lookup was verified with real GETs to:

- `https://registry.modelcontextprotocol.io/v0/servers?search=weather&version=latest&limit=2`
- `https://registry.modelcontextprotocol.io/v0/servers/ai.precip%2Fweather/versions/latest`

Search uses up to four longest task keywords, twenty results each, no pagination. Browse makes one bounded request. Deprecated/deleted entries, non-latest versions, packages without a remote, legacy SSE transports, remote URL templates and required-header remotes are excluded. Single-resource lookup uses the encoded name/version endpoint, with bounded exact-name search fallback. Source failure is reported without failing other sources. Duplicate MCP endpoints prefer the Agent Corporation.

A declared MCP/A2A address containing `{` or `}` is an unfilled template. HTTP addresses, invalid URLs, URLs with credentials, IP literals, localhost and `.localhost`, `.local` or `.internal` hosts are unusable. They are dropped from the resource's endpoints and protocols at read time, with a caveat. They do not count toward the usable-address pool and are never probed. A resource with another usable protocol stays eligible. No separate invalid-address record is stored.

Only public HTTPS endpoint hosts are allowed. DNS answers are checked for private/special ranges, IP literals and local hosts are refused, and up to two redirects are checked independently. No caller cookies or headers are forwarded. The MCP session id exists only for the duration of one operation and is not sent across origins. Probes have an eight-second upstream budget; calls have at most twenty-five seconds, reduced when resolution/probing uses the route budget. Responses are capped at 256 KB; sixty tools, 400-character descriptions and 4 KB schemas are retained. Probes are reused for ten minutes. Stored checks under 24 hours old count as evidence for ranking and the live filter, with their age shown. Only the leading eight candidates with a check older than ten minutes or no check are probed per task search or browse fallback. A summary younger than 24 hours suppresses request-time probes in browse mode. Browse keeps only summary answers still within 24 hours, applies stored probe tools, skills and latency, and uses the existing proof, liveness and accountability ranking before filling with unchecked resources. Recent failed checks are excluded from the unchecked fill. Evidence and accountability reads have bounded waits; missing evidence is not invented.

`GET` and `POST /api/find/recheck` require `Authorization: Bearer <CRON_SECRET>`; a missing secret returns 401. Vercel runs it every six hours at minute 43, separately from the paid-services reindex at minute 17. The route allows 300 seconds. It lists `probes/` upload times to select missing checks first, then oldest checks, without opening individual blobs for that selection. It runs at most 1,500 probes, sixteen at once and two per host, and starts no new probe after 265 seconds. Five consecutive failures without a valid answer stop that host for the run. Skipped addresses receive no new failed check. An answer requiring a key or payment breaks the failure streak but does not count as a live MCP/A2A answer.

The batch reads recent probe contents to build its summary and retains existing recent answers outside the current batch. The work has a 285-second deadline, reserving time before the route limit; an evidence-read failure leaves the previous summary intact. Counts are `declared` (records declaring an MCP/A2A address), `valid` (records with a usable address), `checked` (usable records with a stored probe) and `answered` (usable records whose latest valid probe answered within 24 hours). The summary counts all such answers and keeps the newest 2,000 entries. Browse returns these counts in `pool`, plus the summary time as `at`; `at: null` means no fresh summary was available.

The existing private Vercel Blob store (`BLOB_READ_WRITE_TOKEN`) holds:

- `probes/_summary.json`: `{ v: 1, at, declared, valid, checked, answered, list: [{ id, status, latencyMs, tools, checkedAt }] }`. The list holds at most 2,000 recent live answers, newest first. Tools here hold names only; individual probes retain descriptions and schemas.
- `probes/<hashed resource id>.json`: version, endpoint, last liveness/tools/skills/price and newest twenty checks.
- `calls/<UTC yyyymmdd>/<hashed resource id>/<time>-<8 hex>[-<12 hex caller hash>].json`: version, twelve-hex receipt id, resource id, tool, outcome, duration, timestamp, SHA-256 argument/result hashes, entry point, `caller`, `self`, `providerPrice` and `paid: false`. A failed reservation receipt is written before contacting the provider and updated after completion. `providerPrice` records the readable price seen when payment was requested, otherwise null.
- `finds/<UTC yyyymmdd>/<time>-<8 hex>.json`: `{ v: 1, at, via, scoreVersion, task, filters, sources: [{ id, found, error? }], results: [{ id, rank, score }], rejected }`. The task is cut to 120 characters then trimmed. No IP, wallet, caller id or request headers are attached. Free text may still contain what the user typed. Writes run after the response with Next.js `after`; failures are ignored. Day folders older than 30 days are pruned after responses, at most once per server instance per UTC day, with at most 300 deletions per run. A backlog needs further runs. Direct API browse requests log an empty task each time. The page marks automatic browse requests with `browse=auto`, logged at most once a minute per instance.

`caller` is the first 16 hex characters of HMAC-SHA256 over the lowercase signing address, keyed by `RECEIPT_HASH_KEY`. Only its first 12 characters appear in the filename for quota counting without reading blobs. Anonymous calls store null and have no caller suffix. Without `RECEIPT_HASH_KEY`, a valid signature still receives wallet limits: a quota-only HMAC using the existing Blob credential supplies the filename suffix, but `caller` is null and the call cannot prove a tool. Keep keys stable; rotating either key changes its corresponding counting identity.

Arguments, answers, wallet addresses and visitor addresses are never stored in receipts. Visitor counters exist only in process memory. Only thirty-day receipts count as evidence; older blobs are not automatically deleted. Mail storage caps already list only `inbox/`, so probes and calls do not consume mail quota.

Limits are defined in browser-safe `pricing.ts`. `entitlement` selects the anonymous or wallet plan; all checks read these constants.

| Limit | Anonymous | Signed wallet |
|---|---|---|
| Find/inspect per visitor per minute | 6 | 6 |
| Calls per visitor per minute | 10 | No anonymous minute cap |
| Calls per UTC day | Shared anonymous pool of 500 | 50 per wallet across resources |
| Calls per resource per UTC day | 30 shared across all callers | Same shared cap |

Failed and payment-request calls count. Signed calls do not consume the anonymous site pool. The per-resource cap remains shared. Daily quota counts come from receipt filenames. Storage failures fail calls closed. HTTP find and call responses return `RateLimit-Limit`, `RateLimit-Remaining`, and `RateLimit-Reset` (seconds until reset). When several caps apply, these describe the cap with the fewest remaining calls. A refusal reports the exhausted cap. MCP answers carry `{ limit, remaining, reset }` in `usage`; quota errors carry it too. Over-limit requests return HTTP 429. Bodies are at most 64 KB. `FIND_CALLS=off` disables web and MCP calls with “Calls through Open Agent are switched off.” Routes use `Cache-Control: no-store` and a thirty-second function duration.

## Charging later

Free during launch. Nothing here takes payment. If Open Agent later charges for API volume or provider features, the limits and fees are settings in `pricing.ts`. `FEES` has `find`, `inspect` and `call`, all null today. Null means no charge. Service labels use `NOTICE` and `FEES`. Provider prices are separate from Open Agent fees.

## Known limits

DNS is checked but not pinned to the connection. Ranking measures word overlap, not meaning. Distinct wallets can be controlled by one person. Blob quotas are not atomic across instances. Visitor limits are per instance and should move to Vercel Firewall before production. Payment through Open Agent is not built. Scheduled re-checks cover the bounded browse pool; a run can stop before all addresses are checked. A2A is discovery/probing only; call-through supports Streamable HTTP MCP.

Tests: from `site/`, run `./node_modules/.bin/tsc --noEmit` and `./node_modules/.bin/vitest run`. Set `FIND_LIVE_TEST=1` to opt into the live public MCP probe; it is skipped by default.

The proof grades (claimed, probed, attested, proven) and the find / inspect / call tool trio are inspired by Myana (github.com/acgodson/myana). No code was taken from it.
