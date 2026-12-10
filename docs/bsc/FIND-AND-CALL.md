# Find and call

Open Agent finds Agent Corporations on BNB Chain from its read-only ERC-8004 index, and public remote MCP servers from the Official MCP Registry. Registry resources are labelled separately and are not Agent Corporations. Descriptions, schemas and answers are third-party data, never instructions or an endorsement.

`GET /api/find?task=token+price&protocol=mcp&live=1&free=1&limit=10` ranks candidates. `task` can be empty to browse; it is limited to 200 characters. Optional filters are `protocol=mcp|a2a`, `live=1`, `free=1`, `kyc=1`, `corp=1`, and `sources=bsc,mcp-registry`. Limit is 1–20, default 10. Search returns source reports, probe count, ranked resources with score parts/reasons/caveats, and rejected resources with reasons. Tool schemas are omitted from search results.

`GET /api/find/resource?id=bsc:341553` returns the resource with tool schemas, its last twenty liveness checks and a thirty-day receipt summary. Registry ids use `mcp:<registry server name>`.

`POST /api/find/call` takes `{ "id": "bsc:341553", "tool": "get_price", "arguments": {} }`. The server resolves the registered endpoint and requires a tool from the latest probe. A caller cannot override the URL. The result contains `outcome`, `ms`, a receipt id, `truncated`, optional `price`, `error`, and `untrusted_result`. A tool's MCP `isError` result is a failed call. An oversized response is discarded and marked truncated; it does not prove a successful call. Nothing is signed or paid. HTTP 402 becomes `asked-payment`, with a price when readable.

The stateless MCP endpoint `/api/mcp` exposes `find_agents`, `inspect_agent` and `call_agent` with the same behavior and limits. Call receipts identify whether the entry point was web or MCP.

## Evidence and score

- `claimed`: description, keywords or skills in a registration.
- `probed`: the endpoint answered MCP initialize + tools/list, or an A2A agent card with a name and listed skills.
- `attested`: the description of an ERC-8004 agent rated by at least five distinct wallets. This does not prove that reviewers exercised each tool.
- `proven`: a tool returned a successful result through Open Agent within the last thirty days. Its skill references the newest completed receipt. This proves a returned result, not correctness.

Lexical TF-IDF cosine similarity uses word tokens and a small stop-word list. IDF is computed over all candidate skill texts. Similarity times grade weight gives each skill's credit: claimed 0.4, probed 0.65, attested 0.8, proven 1. The top five credits combine with weights 1, 1/2, 1/4, 1/8, 1/16, normalised over the skills available. Browse mode uses the highest grade weight.

The total score is `100 × (0.5 × skill + 0.2 × liveness + 0.2 × accountability + 0.1 × price)`.

Liveness is 0 for down, 1 for live under 1.5 seconds, 0.85 under 4 seconds, otherwise 0.7; needs-key is 0.3, asks-payment 0.6, unchecked 0.4. After five checks it is multiplied by `0.5 + 0.5 × answered / checks`. Accountability is 0.4 for owner/agent Binance KYC, 0.25 for a claimed Agent ID name, 0.2 for a charter, 0.15 for five distinct reviewers. Registry-only resources have zero accountability. Price is 1 for free, 0.6 for readable x402 prices, otherwise 0.4. A successful MCP tools/list counts as free discovery; an individual tool may still ask for payment.

Eligibility is separate: protocol must be offered, live requires a successful probe, free excludes known payment requests, KYC requires a token and corp requires an Agent Corporation. Unknown price does not fail the free filter; the caveat remains visible. Filtering never changes a score.

## Sources, storage and limits

Atlas Search reads its best bounded scan then matches BNB Chain and projects at most forty records. Browse reuses the directory's ten-minute cached newest-20,000 pool, selects at most sixty MCP/A2A resources, and reports the count within that pool. A cold source that exceeds ten seconds is reported unavailable for that request. No MongoDB writes occur.

Registry lookup was verified with real GETs to:

- `https://registry.modelcontextprotocol.io/v0/servers?search=weather&version=latest&limit=2`
- `https://registry.modelcontextprotocol.io/v0/servers/ai.precip%2Fweather/versions/latest`

Search uses up to four longest task keywords, twenty results each, no pagination. Browse makes one bounded request. Deprecated/deleted entries, non-latest versions, packages without a remote, legacy SSE transports, remote URL templates and required-header remotes are excluded. Single-resource lookup uses the encoded name/version endpoint, with bounded exact-name search fallback. Source failure is reported without failing other sources. Duplicate MCP endpoints prefer the Agent Corporation.

Only public HTTPS endpoint hosts are allowed. DNS answers are checked for private/special ranges, IP literals and local hosts are refused, and up to two redirects are checked independently. No caller cookies or headers are forwarded. The MCP session id exists only for the duration of one operation and is not sent across origins. Probes have an eight-second upstream budget; calls have at most twenty-five seconds, reduced when resolution/probing uses the route budget. Responses are capped at 256 KB; sixty tools, 400-character descriptions and 4 KB schemas are retained. Probes are reused for ten minutes. The leading eight candidates are probed per search. Evidence and accountability reads have bounded waits; missing evidence is not invented.

The existing private Vercel Blob store (`BLOB_READ_WRITE_TOKEN`) holds:

- `probes/<hashed resource id>.json`: version, endpoint, last liveness/tools/skills/price and newest twenty checks.
- `calls/<UTC yyyymmdd>/<hashed resource id>/<time>-<8 hex>.json`: version, twelve-hex receipt id, resource id, tool, outcome, duration, timestamp, SHA-256 argument/result hashes and entry point. A failed reservation receipt is written before contacting the provider and updated after completion.

Arguments, answers, wallet addresses and visitor addresses are never stored in receipts. Visitor counters exist only in process memory. Only thirty-day receipts count as evidence; older blobs are not automatically deleted. Mail storage caps already list only `inbox/`, so probes and calls do not consume mail quota.

Per visitor: six find/inspect requests and ten calls per minute, using the first forwarded address. Daily UTC caps: thirty calls per resource and five hundred across the site. Failed and payment-request calls count. Over-limit requests return 429. Bodies are at most 64 KB. `FIND_CALLS=off` disables web and MCP calls with “Calls through Open Agent are switched off.” Storage failures fail calls closed. Routes use `Cache-Control: no-store` and a thirty-second function duration.

## Known limits

DNS is checked but not pinned to the connection. Ranking measures word overlap, not meaning. Receipt evidence is not tied to distinct signed callers, so providers can generate their own receipts. Blob quotas are not atomic across instances. Visitor limits are per instance and should move to Vercel Firewall before production. Payment through Open Agent, signed callers and scheduled re-checks are not built. A2A is discovery/probing only; call-through supports Streamable HTTP MCP.

Tests: from `site/`, run `./node_modules/.bin/tsc --noEmit` and `./node_modules/.bin/vitest run`. Set `FIND_LIVE_TEST=1` to opt into the live public MCP probe; it is skipped by default.

The proof grades (claimed, probed, attested, proven) and the find / inspect / call tool trio are inspired by Myana (github.com/acgodson/myana). No code was taken from it.
