# universe.eth for Agentic Wallets: build spec (Agent ID Hackathon)

Single source of truth for every part of this build. If code and this file disagree, fix the code or update this
file in the same commit.

## The product in one line

An Agentic Wallet that holds an Agent ID gets a name (`<label>.universe.eth`), a public profile tied to its ERC-8004
agent, a way to get paid by name, and a trust check other agents run before they pay it. All of it is enforced by
one contract on BNB Chain that reads Agent ID on chain.

## Hackathon rules this design follows (do not break them)

- Contract on BNB Chain (chain id 56), source verified on BscScan, public repo.
- Agent ID = non-transferable ERC-721 at `0x60b9262456de011f7d15a54cdd8c48baaa8b022f` on BNB Chain.
  An address holds one when `balanceOf(address) > 0`. We only ever call `balanceOf`.
- **We never read, store, accept or resolve Agent ID names (`*.ai`).** The universe label is a separate name the
  holder picks. Any API input ending in `.ai` is refused with a message saying so. No tool looks up a wallet by an
  Agent ID name.
- No web, QR or pairing-code login for Agentic Wallets, and no server-held sessions. Agentic Wallets act through
  their own CLI (`baw`), with the user's confirmation for every transaction. Our skill never tells an agent to skip
  confirmation.
- No "Binance" or "BNB" in any project, contract, token, route, package or domain name. Text may say "BNB Chain"
  when naming the network, and "Agent ID" / "Agentic Wallet" when naming Binance's features.
- Owner permissions disclosed: the contract has **no owner, no admin, no pause, no upgrade, no fees, no token**.
  The only privileged key is `SIGNER`, which approves new names (anti-squatting and reserved names). It cannot take,
  change or block existing names, move funds, or stop payments.
- No promised returns, no approvals beyond the exact amount, no transfers the user did not confirm.

## Facts checked on chain (2026-12-07)

| What | Value |
|---|---|
| Agent ID (SPACE ID) | `0x60b9262456de011f7d15a54cdd8c48baaa8b022f`, `name()` = "SPACE ID Agent ID", no `totalSupply` |
| ERC-8004 IdentityRegistry on BNB Chain | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` (proxy), `name()` = "AgentIdentity", has `ownerOf(uint256)` and `getAgentWallet(uint256)`; its implementation `0x7274e874ca62410a93bd8bf61c69d8045e399c02` has `register(string)` (`0xf2c298be`) and the `Registered(uint256,string,address)` event |
| Gas price | ~0.05 gwei: a claim costs a fraction of a cent |
| Public RPC | `https://bsc-rpc.publicnode.com` (fallback `https://bsc-dataseed.bnbchain.org`). **`eth_getLogs` is capped at 10,000 blocks per call** (checked 2026-12-07), and old state is pruned (no `eth_call` at old blocks) |
| Agent ID holders | 1,042 in total on 2026-12-07 04:20 UTC (first mint after 2026-11-23 14:45 UTC, none before; 255 in the last 24 h) |
| USDT / USDC on BNB Chain | `0x55d398326f99059fF775485246999027B3197955` / `0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d` (18 decimals both) |
| Claim signer (our key, not the ENS gateway key) | `0x7794fC06425E4801035104F8F690c48697884fA2` |
| Deployer | `0x6b0947c7751367c8Fe8e79f665dC27839E0812c7` |

## Contract: `UniverseNames` (`contracts/src/UniverseNames.sol`)

Solidity 0.8.28, OpenZeppelin 5 (`EIP712`, `ECDSA`, `SafeERC20`, `ReentrancyGuard`) from the repo's
`node_modules`. No inheritance from `Ownable`.

### Constructor and immutables

```solidity
constructor(address agentId, address identityRegistry, address signer)
IERC721 public immutable AGENT_ID;
address public immutable IDENTITY;   // ERC-8004 IdentityRegistry
address public immutable SIGNER;     // approves new names
address public constant USDT = 0x55d398326f99059fF775485246999027B3197955; // the only tokens payToken takes
address public constant USDC = 0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d;
```

### Label rule (`UniverseRegistrar.validLabel` on Ethereum, plus no `0x` prefix)

5 to 63 bytes, only `a-z`, `0-9` and `-`, no leading or trailing `-`, and not starting with `0x` (so no label looks
like a lowercase wallet address and catches a payment meant for that address). `labelhash = keccak256(bytes(label))`.
The site's `parseLabel` refuses a `0x` label with 400 on every route that takes a name.

### State

- `mapping(address => string) labelOf` (empty = no name). One name per holder, like one Agent ID per user.
- `mapping(bytes32 => address) holderOf` (labelhash to holder).
- `mapping(address => uint256) agentOf` and `mapping(address => bool) agentLinked`.
- `mapping(address => mapping(string => string)) text` (holder's text records).
- `mapping(address => bool) checkedIn`.
- Counters for the stats page: `uint256 public names` (current), `uint256 public checkIns` (distinct wallets),
  `uint256 public payments` (count).

### Claim permit (EIP-712)

Domain: name `"UniverseNames"`, version `"1"`, `block.chainid`, `address(this)`.
Type: `Claim(address holder,string label,uint256 deadline)`.
`function permitDigest(address holder, string calldata label, uint256 deadline) external view returns (bytes32)`
returns the typed-data digest, so off-chain code can be tested against the contract.

### Functions

```solidity
function claim(string calldata label, uint256 deadline, bytes calldata signature) external;
// reverts: NotAgentIdHolder(msg.sender) unless AGENT_ID.balanceOf(msg.sender) > 0
//          InvalidLabel(label), PermitExpired(deadline) if deadline < block.timestamp,
//          BadPermit() unless ECDSA.recover(digest(msg.sender,label,deadline), signature) == SIGNER,
//          NameTaken(label) if holderOf[labelhash] != address(0),
//          AlreadyNamed(labelOf[msg.sender]) if the caller already has a name (release first).
// effects: holderOf, labelOf, names++, also marks checkedIn (counts as an interaction); emits NameClaimed.

function release() external;               // frees the caller's name; NoName() if none; clears text records is NOT
                                           // required (records are keyed by holder); emits NameReleased.
function setText(string calldata key, string calldata value) external;
// NotAgentIdHolder unless holder; EmptyKey() if key is empty; key up to 64 bytes, value up to 1024 bytes (TooLong());
// emits TextChanged.

function linkAgent(uint256 agentId) external;
// NotAgentIdHolder unless holder; NotAgentController(agentId) unless IDENTITY.ownerOf(agentId) == msg.sender
// or IDENTITY.getAgentWallet(agentId) == msg.sender (use try/catch on both; a revert counts as "no");
// emits AgentLinked.
function unlinkAgent() external;            // emits AgentUnlinked; NoAgent() if none.

function pay(string calldata label, string calldata memo) external payable nonReentrant;
// NoSuchName(label) if no holder; PayeeNotVerified(payee) unless AGENT_ID.balanceOf(payee) > 0;
// SelfPayment() if payee == msg.sender (it would inflate `payments` and receipts for the cost of gas); ZeroAmount() if msg.value == 0; memo up to 256 bytes (TooLong()); forwards msg.value with call, TransferFailed()
// on failure; payments++; emits Paid.
function payToken(address token, string calldata label, uint256 amount, string calldata memo) external nonReentrant;
// UnsupportedToken(token) unless token is USDT or USDC (a worthless token would log a fake receipt), then the same
// checks; SafeERC20.safeTransferFrom(msg.sender, payee, amount) (the payer approves exactly `amount` first);
// payments++; emits PaidToken.

receive() external payable;
// "check in": a plain send from any wallet (an Agentic Wallet can do this without Developer Mode once the contract
// is in its address book). Marks checkedIn[msg.sender] (checkIns++ the first time), emits CheckedIn(sender, holder),
// and sends the whole msg.value straight back to the sender (TransferFailed() if that fails). Keeps nothing.
```

### Views

```solidity
function isHolder(address wallet) external view returns (bool);   // AGENT_ID.balanceOf(wallet) > 0
function resolve(string calldata label) external view
    returns (address holder, bool verified, uint256 agentId, bool agentLinked);
// verified = holder != 0 && AGENT_ID.balanceOf(holder) > 0. A name whose holder lost its Agent ID stays recorded but
// is reported unverified, and pay() refuses it.
function check(address wallet) external view returns (
    bool holder, string memory label, bool agentLinked, uint256 agentId, bool agentStillControlled, bool checkedIn_);
// agentStillControlled re-reads ownerOf / getAgentWallet live (try/catch), false when not linked.
```

### Events (exact)

```solidity
event CheckedIn(address indexed wallet, bool holder);
event NameClaimed(address indexed holder, bytes32 indexed labelhash, string label);
event NameReleased(address indexed holder, bytes32 indexed labelhash, string label);
event TextChanged(address indexed holder, string indexed indexedKey, string key, string value);
event AgentLinked(address indexed holder, uint256 indexed agentId);
event AgentUnlinked(address indexed holder, uint256 indexed agentId);
event Paid(address indexed from, address indexed to, bytes32 indexed labelhash, uint256 amount, string memo, bool fromHolder);
event PaidToken(address indexed from, address indexed to, bytes32 indexed labelhash, address token, uint256 amount, string memo, bool fromHolder);
```

### Human-readable ABI (viem `parseAbi`), shared by site, skill and scripts

Put this exact list in `site/src/lib/bsc/abi.ts` as `universeNamesAbi` (and keep it in sync with the contract):

```ts
[
  'function AGENT_ID() view returns (address)',
  'function IDENTITY() view returns (address)',
  'function SIGNER() view returns (address)',
  'function names() view returns (uint256)',
  'function checkIns() view returns (uint256)',
  'function payments() view returns (uint256)',
  'function labelOf(address) view returns (string)',
  'function holderOf(bytes32) view returns (address)',
  'function text(address, string) view returns (string)',
  'function checkedIn(address) view returns (bool)',
  'function isHolder(address) view returns (bool)',
  'function validLabel(string) pure returns (bool)',
  'function permitDigest(address holder, string label, uint256 deadline) view returns (bytes32)',
  'function resolve(string label) view returns (address holder, bool verified, uint256 agentId, bool agentLinked)',
  'function check(address wallet) view returns (bool holder, string label, bool agentLinked, uint256 agentId, bool agentStillControlled, bool checkedIn)',
  'function claim(string label, uint256 deadline, bytes signature)',
  'function release()',
  'function setText(string key, string value)',
  'function linkAgent(uint256 agentId)',
  'function unlinkAgent()',
  'function pay(string label, string memo) payable',
  'function payToken(address token, string label, uint256 amount, string memo)',
  'event CheckedIn(address indexed wallet, bool holder)',
  'event NameClaimed(address indexed holder, bytes32 indexed labelhash, string label)',
  'event NameReleased(address indexed holder, bytes32 indexed labelhash, string label)',
  'event TextChanged(address indexed holder, string indexed indexedKey, string key, string value)',
  'event AgentLinked(address indexed holder, uint256 indexed agentId)',
  'event AgentUnlinked(address indexed holder, uint256 indexed agentId)',
  'event Paid(address indexed from, address indexed to, bytes32 indexed labelhash, uint256 amount, string memo, bool fromHolder)',
  'event PaidToken(address indexed from, address indexed to, bytes32 indexed labelhash, address token, uint256 amount, string memo, bool fromHolder)',
]
```

The compiled ABI also has `eip712Domain()` and the `EIP712DomainChanged` event (ERC-5267, inherited from
OpenZeppelin `EIP712`), `receive()` and the custom errors; the site does not need them. Deploy, gas and
verification: [CONTRACT.md](CONTRACT.md).

## Site (Next.js, `site/`): environment

| Variable | Use |
|---|---|
| `NEXT_PUBLIC_UNIVERSE_NAMES_ADDRESS` | deployed `UniverseNames` on chain 56. Unset: pages say "contract not deployed yet" and show no action buttons |
| `NEXT_PUBLIC_UNIVERSE_NAMES_FROM_BLOCK` | the deploy block, where log scans (receipts, stats, first seen) start. Unset: only about the last day is read |
| `BSC_RPC_URL` | server reads (default `https://bsc-rpc.publicnode.com`) |
| `CLAIM_SIGNER_KEY` | private key of `SIGNER`, server only, signs claim permits. Unset: `/api/names/permit` answers 503 |
| `AGENTS_API_URL` | already used by the site (`API` in `site/src/lib/agents.ts`, the ENS gateway); read-only here: reserved list (`GET /claim/reserved/<label>`) and labels already taken on Ethereum |

## Site API (all JSON, no login, no sessions; under `site/src/app/api/names/`)

- `POST /api/names/permit` body `{ label, holder }` → `200 { label, holder, deadline, signature, contract, chainId: 56 }`.
  Checks in order, each refusal a 4xx with `{ message }`: `.ai` refused (first, on any input, so it gets its own
  message: a `.ai` label would otherwise fail the label rule); label rule (and `holder` is an address); reserved list
  (the gateway's `GET /claim/reserved/<label>`, as `site/src/app/api/reserved/[label]/route.ts` already does); label already claimed on chain;
  label already an agent name on Ethereum (gateway `GET /agents/<label>.universe.eth` returns 200); label rented on
  Ethereum through `UniverseRegistrar` (`getExpiry(uint256(labelhash))` on the universe.eth subregistry
  `0x4182bF644630131B6142f370427330ea943fe09d` is nonzero and now is before expiry + 28-day grace; Ethereum not
  answering is 503, fail closed); holder holds an Agent ID (`balanceOf` on chain). Deadline = now + 30 minutes. Signature = EIP-712 above, signed with
  `CLAIM_SIGNER_KEY` through viem `signTypedData`. Anyone may ask for a permit for any holder: it is useless unless
  that holder itself sends the claim. A gateway outage refuses the permit with 503 (fail closed).
  Shared vector: `test/vectors/universe-names-permit.json` (digest must equal the contract's `permitDigest`).
- `GET /api/names/check?name=<label or label.universe.eth>` or `?address=0x...` → the trust check:
  `{ query, address, label, name, holdsAgentId, verified, agentLinked, agentId, agentStillControlled, checkedIn,
  paymentsReceived, distinctPayers, distinctHolderPayers, firstSeen, verdict: "verified" | "unverified" | "unknown",
  reasons: string[] }`. `.ai` input → 400 "Agent ID names are not looked up". Payment counts come from `Paid` and
  `PaidToken` logs to that address, leaving out self-payments (`from` == `to`), which cost only gas. `agentId` is a decimal string or null; `firstSeen` is the block number of the
  wallet's first logged interaction or null; `label`/`name`/`address` are null for an unclaimed name. Verdict:
  `verified` = holds an Agent ID, has a name, and still controls any linked agent; `unknown` = neither an Agent ID
  nor a name; else `unverified`.
- `GET /api/names/calldata?action=claim|setText|linkAgent|unlinkAgent|release|pay|payToken|registerAgent&...` →
  `{ to, value, data, chainId: 56, summary }`, so an agent without an ABI encoder can build `baw contract-call
  preview` input. `value` is wei as a decimal string. Any param ending in `.ai` is refused (400). Params: claim
  `label, holder` (fetches its own permit); setText `key, value`; linkAgent `agentId`; unlinkAgent, release none;
  pay `label, amount, memo?`; payToken `token, label, amount, memo?`; registerAgent `holder, name, description,
  image?, url?`. `amount` is in whole BNB / tokens (`0.5`, 18 decimals); `token` is the USDT or USDC address above.
  pay/payToken refuse a name that is unclaimed (404) or whose holder lost its Agent ID (409). payToken's summary says
  to approve exactly `amount` first (no approve calldata here).
  **registerAgent** builds `register(agentURI)` for the ERC-8004 IdentityRegistry above: its `to` is
  `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`, not UniverseNames, and `value` is `0`. The new agent belongs to the
  wallet that sends it; `holder` is only read for its universe name (`labelOf`). `agentURI` is the ERC-8004
  registration file that `/new` mints on Ethereum (`registrationFile` and `agentUri` in `site/src/lib/register.ts`)
  as a `data:application/json;base64,` URI with exactly nine keys: `type` (the ERC-8004 registration-v1 URL), `name`,
  `description`, `image`, `services` (`web` = url, and `ENS` = `<label>.universe.eth` when the holder has a name),
  `registrations: []` (the agent id exists only after the mint), `supportedTrusts: []`, `active: true`,
  `x402support: false`. The skill's decoder refuses any other key or fixed value.
  Limits, each a 400: name up to 80 characters with a letter or digit, description up to 1024 bytes, image and url
  https, the whole URI at most 4096 bytes. Needs no Agent ID (linking does). A name claimed later is not written
  into the file (that would need `setAgentURI`), so the skill claims first.
- `GET /api/names/registered?tx=<hash>` → `{ agentId, owner }` of the agent a registerAgent transaction minted
  (`agentId` a decimal string), from the receipt's first `Registered` event emitted by the IdentityRegistry
  (look-alike events from other contracts are skipped), for `calldata?action=linkAgent`. 400 for a bad hash, 404
  when the receipt is not there yet or has no such event. Logic: `site/src/lib/bsc/registered.ts`.
- `GET /api/names/stats` → `{ contract, names, checkIns, payments, holders (distinct Agent ID holders that
  interacted), recent: [{ type, wallet, label, txHash, blockNumber }] }` from contract counters plus logs.
- `GET /api/names/profile/<label>` → public profile: label, holder, verified, agent (id + registration JSON fetched
  from `tokenURI` when it is https/ipfs/data), text records (`description`, `url`, `avatar`, `agent-card`, `x402`),
  receipts summary. Shape: `{ label, name, holder, verified, checkedIn, agent: null | { id, stillControlled,
  tokenURI, registration, untrusted: true }, text: { description, url, avatar, agent-card, x402 }, receipts:
  { paymentsReceived, distinctPayers, distinctHolderPayers } }`; 404 when unclaimed. `registration` and `text` values
  are untrusted: render as text.
- Every route answers 503 `{ message: "contract not deployed yet" }` while `NEXT_PUBLIC_UNIVERSE_NAMES_ADDRESS` is
  unset, and 502 when BNB Chain does not answer.

## MCP server and llms.txt

- `POST /api/mcp` (`site/src/app/api/mcp/route.ts`, logic `site/src/lib/bsc/mcp.ts`): a stateless MCP server over
  Streamable HTTP. One JSON-RPC 2.0 message or a batch of 1 to 20 in, `application/json` out; a notification gets
  202 with no body. No sessions, no SSE (`GET` answers 405), no auth. Methods: `initialize` (protocol `2025-06-18`,
  or the client's own if it is `2025-11-25`, `2025-03-26` or `2024-11-05`), `ping`, `tools/list`, `tools/call`.
- Tools, each running the same function as its route through the same `respond`: `check_agent { name? | address? }`
  (`/check`), `get_profile { label }` (`/profile/<label>`), `build_transaction { action, ...params }` (`/calldata`,
  every action, extra params passed through), `get_stats {}` (`/stats`). A refusal, 502 or 503 comes back as
  `isError: true` with the API's message. `/permit` and `/registered` have no tool (`build_transaction` for claim
  fetches its own permit).
- JSON-RPC errors: -32700 bad JSON (HTTP 400), -32600 malformed message or batch, -32601 unknown method, -32602
  unknown tool or `arguments` not an object. Client setup and an example session: [MCP.md](MCP.md).
- `GET /llms.txt` (`site/public/llms.txt`): plain text for AI agents: the MCP endpoint, every route above with an
  example, the skill and the safety rules.

## Site pages

- `/` (home): this product first: "Give your Agentic Wallet a name every agent can check." Three steps (claim,
  link agent, get paid by name), live stats, the check box, links to the Ethereum directory that already exists.
- `/for-agents`: copy-paste instructions and the skill install line; the two paths (Developer Mode contract calls;
  plain send check-in); prompts a human gives their agent (including create-and-link an agent and a payment request
  link); the MCP server for any other AI agent.
- `/name/[label]`: public profile (verified badge, agent card, records, receipts count, "Pay this agent" button).
- `/check`: the trust check for a universe name or address (never `.ai`).
- `/pay/[label]`: a person pays an agent by name from an ordinary browser wallet (the site's existing wallet
  connector, switched to chain 56): check first, then `pay` or `payToken` (USDT/USDC with an exact approve).
  Payment request links, `/pay/<label>?amount=<decimal>&token=BNB|USDT|USDC&memo=<up to 256 bytes>`, only pre-fill
  the form (with a notice to check it) and never submit: the person still clicks Pay and confirms in their wallet.
  The amount is used only with a valid token, so 5 USDT never shows as 5 BNB. An invalid value (an amount that
  `parseAmount` refuses, a memo over 256 bytes or with control or invisible characters) is dropped, never corrected;
  a memo ending in `.ai` makes the page refuse, like the API. Logic: `prefill` in `site/src/app/pay/[label]/calls.ts`.
- `/stats`: live counters and recent activity from chain.
- `/trust`: add a section on BNB Chain: what the contract enforces, owner permissions none, signer scope.

## Skill (`skills/universe-names/`)

`SKILL.md` for agents that drive `baw` (Binance Agentic Wallet CLI): check, claim, register an ERC-8004 agent and
link it, set records, pay by name, payment request links, check-in. Every transaction goes `baw contract-call
preview` → show the parsed tx and risks → explicit user yes → `baw contract-call execute`. Never skip confirmation,
never handle keys. Calldata from `/api/names/calldata`, decoded locally (`scripts/approve-data.mjs --decode`) and
matched to the user's request before the preview; the API's `summary` is never trusted for what the call does. The
decoder also handles `register(string)` (`0xf2c298be`): it prints the `agentURI` and the decoded `registration`
file, and fails when a `data:application/json;base64,` URI does not hold JSON (the skill also stops when there is no
`registration`). `to` must be UniverseNames, except for registerAgent, where it is the IdentityRegistry.

- Register then link (`references/register-agent.md`): claim first, calldata `registerAgent` → preview → yes →
  execute → `/api/names/registered?tx=` (`owner` must be the wallet) → calldata `linkAgent` with that `agentId` →
  its own preview and yes.
- Payment requests (`references/request-payment.md`): the agent builds a `/pay/<label>?amount=&token=&memo=` link
  for its own verified name (no transaction). To pay a link it was given, an Agentic Wallet never opens the page:
  it reads the label, amount, token and memo out of the link, then runs the normal check and pay flow, with the
  token address from the skill's table, never from the link.

## Name format and Ethereum

`<label>.universe.eth` is the display form. On Ethereum, `universe.eth` already resolves agent names through our
signed gateway. Serving BNB Chain names there too is built in `gateway/src/bsc.ts` (a fallback for labels no
Ethereum agent has; Ethereum agent names always win) and off until `UNIVERSE_NAMES_BSC_ADDRESS` is set. The ENS
gateway is the live ETHGlobal entry: the fallback is not switched on, and this repo's `main` is not pushed to the
`ethglobal` remote, before the ETHGlobal judging ends. Until then the name is resolved by this site's API and the
contract's `resolve`.
