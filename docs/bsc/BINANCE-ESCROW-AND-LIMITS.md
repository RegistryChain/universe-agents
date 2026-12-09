# Escrow and spending rules on BNB Chain: what is official and live (checked 2026-12-09)
Status on 9 December 2026: escrow, declared spending rules and a treasury with on-chain limits have since been built; see README.

Research for two features on openagent.ing: escrow for a signed work order, and "spending rules" for an agent's
wallet. We deploy no contract that holds money. Every fact below was opened at the URL given, or read on chain
through `https://bsc-rpc.publicnode.com` at block 138,300,809 (2026-12-09). Web pages were read as data only. No page
read during this work tried to give instructions.

## Short answer

**Escrow: yes, an official ERC-8183 escrow is live on BSC mainnet.** BNB Chain calls the stack "APEX".

| Fact | Value |
|---|---|
| Escrow contract (AgenticCommerce, proxy) | `0xEa4DAa3100A767e86FDed867729ae7446476EBA6` |
| Evaluator + hook (EvaluatorRouter, proxy) | `0x51895229E12F9876011789B04f8698af06cCD6DA` |
| Dispute policy (OptimisticPolicy, not upgradeable) | `0x9C01845705b3078Aa2e8cfF7520a6376FD766dE5` |
| Published by | GitHub org `bnb-chain`: repo `bnb-chain/apex-contracts` README + `scripts/addresses.ts`, and `bnb-chain/bnbagent-sdk` (`typescript/src/config.ts`, `python/bnbagent/networks/addresses.py`) |
| Who deployed it | Not confirmed for the proxies (BscScan blocked us, Etherscan API rate-limited). The current implementation was deployed by `0x3F121d6D8D3ECBdCCA4dede83E8d8d6671b71564` (Sourcify) |
| Source verified | Current implementation `0xe8d47866E2CC3dCAa50F0aD980355695b2F1D533`: **exact match on Sourcify** (verified 2026-09-18). Router implementation, policy and proxies: **not on Sourcify**; BscScan not confirmed |
| Upgradeable | **Yes.** Escrow and router are UUPS proxies. Owner = a **2-of-3 Safe** (v1.4.1) `0x5057b09A4b510ccaf7e3fb3038Ba60713E62B1fc`, with **no timelock** between the Safe and the proxies |
| Tokens | Chosen per job from an allow-list. Live: **U, USDT, USDC, USD1** (all 18 decimals). **Not BNB** (native is not supported; WBNB is not allowed) |
| Fee | `platformFeeBP = 0` today (treasury `0x…dEaD`). The owner can raise it to at most 10% at any time, and it applies at payout time, so to jobs already funded |
| Who decides | Evaluator = the router. Silence for **7 days** after the agent submits = the agent is paid. The client can dispute. Then **3 of 5 voters** whitelisted by the same Safe must vote "reject" within those 7 days, or the agent is paid anyway |
| Audit | Code and docs cite audit finding IDs (H01, L01–L08, I01–I09), but **no audit report, auditor name or date is published** in the repos or docs we read |
| Used? | Yes: 57,283 jobs created, 1,566 in flight, 21.73 U held in escrow, 0 USDT/USDC/USD1 |

**Spending rules: nothing official is on chain.** The Binance Agentic Wallet enforces limits on Binance's side. They
are set only in the Binance App and read only by the signed-in holder (`baw wallet settings --json`). A visitor cannot
verify them. The only on-chain spending rules near the official SDK come from Altana, a third party (EIP-7702 session
keys).

## Escrow (ERC-8183)

### 1. Addresses

From `bnb-chain/apex-contracts` README ("Source of truth for every deployed address: `scripts/addresses.ts`") and
`scripts/addresses.ts` at commit `f6a3c4f` (2026-09-17). The SDK's `typescript/src/config.ts` (`bsc-mainnet`) and
`python/bnbagent/networks/addresses.py` list the same addresses.

| Contract | BSC mainnet (56) | BSC testnet (97) |
|---|---|---|
| AgenticCommerce proxy (escrow) | `0xEa4DAa3100A767e86FDed867729ae7446476EBA6` | `0xa206c0517B6371C6638CD9e4a42Cc9f02A33B0DE` |
| EvaluatorRouter proxy | `0x51895229E12F9876011789B04f8698af06cCD6DA` | `0xd7d36d66d2f1b608a0f943f722d27e3744f66f25` |
| OptimisticPolicy | `0x9C01845705b3078Aa2e8cfF7520a6376FD766dE5` | `0xd6a4217588f6b1f5657a92a3e94e6422ad771cea` (SDK, addresses.ts); the README table says `0x4f4678d4439fec812ac7674bb3efb4c8f5fb78a6` |
| Default payment token | U `0xcE24439F2D9C6a2289F741120FE202248B666666` | `0xc70B8741B8B07A6d61E54fd4B20f22Fa648E5565` |
| Commerce implementation (published) | `0xd5f9b570c96b5d67702d508c0bfb8b3b09209787` | `0x153783ddbdf5233c591965f04644b1df2d1a7815` |
| Commerce implementation (on chain today) | **`0xe8d47866E2CC3dCAa50F0aD980355695b2F1D533`** | not checked |
| Router implementation | `0xf0cf8f47e5c035f16247ff16e9f367e477ee5007` (published = on chain) | `0x40c0254610d92f1eb9c2d7d5d2114bc4c99d935e` |

A Python SDK comment calls these "the surrounding Pieverse commerce/router/policy proxies" and says the addresses
"originate from the operator's deployment manifest" (`python/bnbagent/networks/addresses.py`). The contracts' security
contact is `https://bugbounty.bnbchain.org/`. So the code is BNB Chain's. Who operates the Safe is not stated.

**Published registry is stale:** both repos list Commerce implementation `0xd5f9…7815`, but the proxy's EIP-1967 slot
holds `0xe8d4…d533` today. The escrow was upgraded at least once after the registry was written.

### 2. On-chain checks (all read 2026-12-09)

| Check | Result |
|---|---|
| `eth_getCode` escrow proxy | 130 bytes (a minimal ERC-1967 proxy) |
| `eth_getCode` implementation `0xe8d4…d533` | non-empty; Sourcify **exact_match** (creation + runtime), name `AgenticCommerceUpgradeable`, solc 0.8.28, deploy tx `0xd5d862e5c0bf152452b7d232c49baaecccec2fae93bda7fe5b73cecdc1b98be6`, block 122,538,030 |
| `eth_getCode` router proxy / router impl / policy / U | 130 / 6,685 / 4,413 / 2,007 bytes (all non-empty) |
| Sourcify: escrow proxy, router proxy, router impl, policy, old impl `0xd5f9…` | no match |
| `owner()` escrow and router; `admin()` policy | `0x5057b09A4b510ccaf7e3fb3038Ba60713E62B1fc` (all three) |
| That owner | a Safe, `VERSION()` = `1.4.1`, `getThreshold()` = 2, `getOwners()` = `0x80D8b6648f84Cb8c1D7CAB226d44Dc5c50f02C00`, `0x0D75dA0eC9FF03cf10ff0841F0B2fb8840C8fa88`, `0x8888d0A88ef8302dfa4BA53c41c2fE3c4E486f42` |
| `paused()` | false (escrow and router) |
| `platformFeeBP()` / `platformTreasury()` | 0 / `0x000000000000000000000000000000000000dEaD` |
| `MAX_PLATFORM_FEE_BP` / `MAX_EXPIRY_DURATION` / `HOOK_GAS_LIMIT` | 1000 (10%) / 31,536,000 s (365 days) / 1,000,000 |
| `isPaymentTokenSupported` | U true, USDT `0x55d398326f99059fF775485246999027B3197955` true, USDC `0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d` true, USD1 `0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d` true, WBNB false, zero address false |
| `decimals()` | U 18, USDT 18, USDC 18, USD1 18 |
| `jobCounter()` / router `inflightJobCount()` | 57,283 / 1,566 |
| Policy | `disputeWindow()` 604,800 s (7 days), `voteQuorum()` 3, `activeVoterCount()` 5 |
| Last 200 jobs (57,084–57,283) | 172 Completed, 17 Expired, 7 Open, 3 Submitted, 1 Rejected. Evaluator and hook = router in all 200. Tokens: 194 U, 2 USDT, 2 USDC, 2 USD1. 22 clients, 28 providers |

**Trust facts the owner Safe controls (from the verified source):**
- `_authorizeUpgrade(address) internal override onlyOwner {}`: 2 of 3 signers can replace the escrow's code, and
  with it any rule, including the funds it holds. Same for the router.
- `setPlatformFee(feeBP_, treasury_)`, capped at `MAX_PLATFORM_FEE_BP = 1_000`. The fee is computed inside
  `complete`, so a change also hits jobs already funded.
- `setPaymentTokenSupported(token, supported)`, `pause()` / `unpause()`. Pause blocks `fund`, `submit`, `complete`,
  `reject` and `settle`, but **not** `claimRefund` ("NOT `whenNotPaused` (guaranteed recovery path)").
- Policy admin (same Safe): `addVoter`, `removeVoter`, `setQuorum`. The quorum is snapshotted when a dispute opens.

**The deployment does not meet BNB Chain's own published rules:**

| apex-contracts says | Mainnet today |
|---|---|
| README: "Owner is a multisig fronted by a `TimelockController`. Required delays: 48h for `AgenticCommerce`, 24h for `EvaluatorRouter`." | Owner is the Safe itself. No timelock |
| design.md §6 R1: "owner-level thresholds **MUST** be `≥ 3-of-5`" | 2-of-3 |
| README: "Voter set on `OptimisticPolicy` has `≥ 3 × voteQuorum` members" | 5 voters, quorum 3 (rule asks for 9) |
| README: policy "voter whitelist" is "**immutable on-chain**" | The policy code has `addVoter` / `removeVoter` / `setQuorum` for the admin |

(We did not check whether the Safe has a module or guard that adds a delay.)

### 3. Functions, states and events

Source: verified implementation on Sourcify (`project/contracts/AgenticCommerceUpgradeable.sol`, `IACP.sol`,
`IACPHook.sol`), router and policy from `bnb-chain/apex-contracts/contracts/`. The function selectors below were
computed with viem, and the two the router checks (`fund` `0xd2e13f50`, `submit` `0x9e63798d`) match its constants.

States (`IACP.JobStatus`): `0 Open, 1 Funded, 2 Submitted, 3 Completed, 4 Rejected, 5 Expired`.

| Step | Who | Call (contract) | Selector |
|---|---|---|---|
| Approve exact amount | client | `approve(escrow, amount)` (token) | `0x095ea7b3` |
| Create job | client | `createJobWithToken(provider, evaluator, expiredAt, description, hook, token)` (escrow) | `0xe1623ca4` |
| (single-token form) | client | `createJob(provider, evaluator, expiredAt, description, hook)`, uses U | `0x41528812` |
| Bind the dispute policy | client | `registerJob(jobId, policy)` (router) | `0x51d5456d` |
| Set price | client **or** provider | `setBudget(jobId, amount, optParams)` (escrow) | `0xdd4ae9d4` |
| Fund | client | `fund(jobId, expectedBudget, optParams)` (escrow): pulls `budget` with `safeTransferFrom` | `0xd2e13f50` |
| Deliver | provider | `submit(jobId, deliverable bytes32, optParams)` (escrow) | `0x9e63798d` |
| Dispute | client | `dispute(jobId)` (policy), within 7 days of submit | `0x86d6282c` |
| Pay out / reject | anyone | `settle(jobId, evidence)` (router): calls `complete` or `reject` per the policy verdict | `0x39c2ebb9` |
| Refund after expiry | anyone | `claimRefund(jobId)` (escrow): pays the client | `0x5b7baf64` |
| Cancel before funding | client | `reject(jobId, reason, optParams)` while Open | `0x41dd26f5` |

Rules enforced in the code (quoted or paraphrased from the verified source):
- `createJob`: `evaluator == 0` reverts `ZeroAddress`; `expiredAt <= block.timestamp + 5 minutes` reverts
  `ExpiryTooShort`; more than 365 days reverts `ExpiryTooLong`; `hook == address(0)` reverts `HookRequired`; the hook
  must pass ERC-165 for `IACPHook`. `client = msg.sender`.
- Router `registerJob`: only the client, only while Open and before expiry, and only if `job.evaluator` and
  `job.hook` are both the router (`RouterNotEvaluator`, `RouterNotHook`), policy must be whitelisted.
- Router `beforeAction` on `fund`: reverts `PolicyNotSet` unless `registerJob` ran.
- `fund`: client only, provider must be set, `job.budget == expectedBudget` (front-running guard), before
  `expiredAt`. A zero budget is allowed and moves no tokens.
- `submit`: provider only, before `expiredAt`. The policy's `onSubmitted` reverts `SubmissionTooLate` if
  `block.timestamp + disputeWindow > job.expiredAt`, so **the agent must submit at least 7 days before expiry**.
- `complete`: evaluator only, from Submitted. Pays `budget − fee` to the provider, fee to the treasury.
- `reject`: client only while Open (no money moves); evaluator only while Funded or Submitted (refunds the client).
- `claimRefund`: anyone, from Funded or Submitted, once `block.timestamp >= expiredAt`; not pausable, no hooks.
- Policy `check`: REJECT if disputed and `rejectVotes >= disputeQuorumSnapshot`; APPROVE once
  `submittedAt + disputeWindow` has passed (also for disputed jobs that did not reach quorum, "audit H01");
  otherwise PENDING. Votes after the window revert `OutsideDisputeWindow`.

Events (escrow): `JobCreated(jobId indexed, client indexed, provider indexed, evaluator, expiredAt, hook)`,
`JobPaymentTokenBound(jobId indexed, token indexed)`, `ProviderSet`, `BudgetSet(jobId indexed, amount)`,
`JobFunded(jobId indexed, client indexed, provider indexed, amount)`, `JobSubmitted(jobId indexed, provider indexed,
deliverable)`, `JobCompleted(jobId indexed, evaluator indexed, reason)`, `JobRejected(jobId indexed, rejector indexed,
reason)`, `JobExpired(jobId indexed)`, `PaymentReleased(jobId indexed, provider indexed, amount)`,
`Refunded(jobId indexed, client indexed, amount)`, `PlatformFeeUpdated`, `PaymentTokenSupportUpdated`.
Router: `JobRegistered`, `JobSettled`, `JobFinalised`. Policy: `Disputed`, `VoteCast`, `QuorumReached`,
`JobInitialised`.

**ABI fragments, ready to paste (viem `parseAbi`):**

```ts
import { parseAbi } from 'viem'

// BSC mainnet (56). Source: bnb-chain/apex-contracts scripts/addresses.ts + on-chain reads 2026-12-09.
export const APEX = {
  commerce: '0xEa4DAa3100A767e86FDed867729ae7446476EBA6',
  router: '0x51895229E12F9876011789B04f8698af06cCD6DA',
  policy: '0x9C01845705b3078Aa2e8cfF7520a6376FD766dE5',
  tokens: {
    USDT: '0x55d398326f99059fF775485246999027B3197955', // 18 decimals
    USDC: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', // 18 decimals
  },
} as const

export const commerceAbi = parseAbi([
  'function createJobWithToken(address provider, address evaluator, uint256 expiredAt, string description, address hook, address token) returns (uint256 jobId)',
  'function setBudget(uint256 jobId, uint256 amount, bytes optParams)',
  'function fund(uint256 jobId, uint256 expectedBudget, bytes optParams)',
  'function submit(uint256 jobId, bytes32 deliverable, bytes optParams)',
  'function complete(uint256 jobId, bytes32 reason, bytes optParams)',
  'function reject(uint256 jobId, bytes32 reason, bytes optParams)',
  'function claimRefund(uint256 jobId)',
  'function getJob(uint256 jobId) view returns ((uint256 id, address client, address provider, address evaluator, string description, uint256 budget, uint256 expiredAt, uint8 status, address hook, uint256 submittedAt, bytes32 deliverable))',
  'function jobPaymentToken(uint256 jobId) view returns (address)',
  'function isPaymentTokenSupported(address token) view returns (bool)',
  'function platformFeeBP() view returns (uint256)',
  'function paused() view returns (bool)',
  'function owner() view returns (address)',
  'event JobCreated(uint256 indexed jobId, address indexed client, address indexed provider, address evaluator, uint256 expiredAt, address hook)',
  'event JobFunded(uint256 indexed jobId, address indexed client, address indexed provider, uint256 amount)',
  'event JobSubmitted(uint256 indexed jobId, address indexed provider, bytes32 deliverable)',
  'event PaymentReleased(uint256 indexed jobId, address indexed provider, uint256 amount)',
  'event Refunded(uint256 indexed jobId, address indexed client, uint256 amount)',
])

export const routerAbi = parseAbi([
  'function registerJob(uint256 jobId, address policy)',
  'function settle(uint256 jobId, bytes evidence)',
  'function jobPolicy(uint256 jobId) view returns (address)',
])

export const policyAbi = parseAbi([
  'function dispute(uint256 jobId)',
  'function check(uint256 jobId, bytes evidence) view returns (uint8 verdict, bytes32 reason)',
  'function disputeWindow() view returns (uint64)',
  'function submittedAt(uint256 jobId) view returns (uint64)',
])
```

### 4. Evaluator: who decides

- The kernel allows any non-zero evaluator, including the client ("Evaluator address. MUST NOT be zero"). Zero
  reverts.
- In practice, **with official contracts only, the evaluator must be the router.** A hook is required. The only
  official hook on mainnet is the router, and the router refuses `fund` unless `registerJob` ran, which requires
  `evaluator == router`. A client-as-evaluator job would need a different hook contract (the repo has
  `contracts/mocks/NoopHook.sol`, but we found no official deployment of it, and we deploy none). All 200 recent jobs
  use the router as evaluator and hook.
- What each party can do:

| State | Client | Provider (agent) | Anyone | Voters (3 of 5) |
|---|---|---|---|---|
| Open | `setBudget`, `registerJob`, `fund`, `reject` (cancel, no money) | `setBudget` | `router.markExpired` after expiry (bookkeeping) | – |
| Funded | nothing (cannot cancel) | `submit` until `expiredAt − 7 days` | `claimRefund` after `expiredAt` | – |
| Submitted | `policy.dispute` within 7 days | nothing | `router.settle` after 7 days (pays the agent unless quorum rejected); `claimRefund` after `expiredAt` | `voteReject` within 7 days, only on disputed jobs |

- At expiry: if the job is Funded or Submitted and not settled, anyone can call `claimRefund`, and the client gets
  the full budget back. Since submit must happen at least 7 days before expiry, a submitted job always has its 7 days
  of dispute time and can be settled before the refund opens.
- What this means for the client: **once funded, the client cannot pull out until `expiredAt`** if the agent does
  nothing. If the agent submits junk and the client disputes, the client only gets money back if 3 of the 5
  operator-picked voters vote reject in time. The voter addresses are not published (not confirmed).

### 5. Tokens and fees

- Per job, from an owner-managed allow-list (`createJobWithToken(..., token)`); `createJob` uses the default token U.
- Live allow-list: U, USDT, USDC, USD1, all 18 decimals on BSC. **No native BNB**, and WBNB is not allowed. Our work
  orders priced in BNB cannot use this escrow. USDT and USDC can.
- Platform fee: 0 today. Owner can set up to 10% (`MAX_PLATFORM_FEE_BP = 1_000`). No fee on reject or refund. No
  evaluator fee (the source: "drops non-spec features (... evaluator fee)").
- The source warns that fee-on-transfer or rebasing tokens break accounting (audit I01). USDT and USDC on BSC are not
  such tokens.

### 6. Hook

Required and non-zero (`HookRequired`, "audit L05"). For the official flow it must be the router. The hook can block
`fund`/`submit`, but never `claimRefund`.

### 7. Audit

- The verified source and `docs/design.md` cite finding IDs "audit H01", "L01"–"L08", "I01"–"I09".
  `docs/erc-8183-compliance.md` says: "The 2026-04-28 revision landed the upgrade-audit fixes".
- **No audit report, auditor name or date is published** in `bnb-chain/apex-contracts` (commit `f6a3c4f`),
  `bnb-chain/bnbagent-sdk` (commit `9ccb752`), or the BNB Chain docs pages under `docs/developer-kit/bnbagent-sdk/`
  in `bnb-chain/bnb-chain.github.io`. Bug bounty: `https://bugbounty.bnbchain.org/`.
- We must say "audit report not published", not "audited".

### 8. BNBAgent SDK vs plain viem

- `@bnbagent/sdk` 0.6.2 (`npm view`, modified 2026-12-03): unpacked **2.57 MB**; deps `viem ^2.24.2`,
  `dotenv`, `@noble/hashes`, `@noble/ciphers`; peers `@turnkey/viem`, `@turnkey/sdk-server`, `@altananetwork/sdk`
  (GPL-3.0); `engines: node >= 20`.
- Wallet backends (README): `SUPPORTED_WALLET_KINDS = ("evm", "twak", "mpc", "turnkey")` plus Altana in
  TypeScript; "`mpc` ... is a **stub by design**". The `evm` provider uses a local keystore (`node:fs`), and
  `twak` spawns a CLI (`node:child_process`). **No EIP-1193 / injected-wallet backend, and no Binance Agentic Wallet
  backend.** It is built for server-side agents.
- The SDK's `createJob` hardcodes `evaluator: this.router.address` and defaults `hook` to the router. Its `fund`
  approves the exact amount by default (TS).
- **Recommendation: call the contracts directly with viem** (we already use `viem` 2.58.10) and the fragment above.
  It is a few small calls, it works with any browser wallet, and it adds no dependency.

### 9. With a Binance Agentic Wallet (`baw`)

All steps are contract calls, so **Developer Mode is required** (`devMode.enabled=true`, switched on only in the
Binance App; it lasts 7 days and each use extends it). Each step: `baw contract-call preview --binanceChainId 56
--from <wallet> --to <to> --value 0 --inputData <hex> --json`, show the preview, then `baw contract-call execute
--requestId <id> --json`.

| Step | `--to` | `--inputData` (viem `encodeFunctionData`) |
|---|---|---|
| 1 | token (USDT/USDC) | `approve(0xEa4D…EBA6, budget)` — exact budget, never "unlimited" |
| 2 | `0xEa4D…EBA6` | `createJobWithToken(agentWallet, router, expiredAt, description, router, token)` |
| 3 | `0x5189…CD6DA` | `registerJob(jobId, 0x9C01…6dE5)` |
| 4 | `0xEa4D…EBA6` | `setBudget(jobId, budget, 0x)` |
| 5 | `0xEa4D…EBA6` | `fund(jobId, budget, 0x)` |

- `execute` returns only a `txHash`. Read `jobId` from the `JobCreated` log in the receipt with an RPC call.
- Preview shows `allowanceChanges`. Check the approval with `baw approvals list --spender <escrow>` afterwards. Fund
  pulls exactly `budget`, so an exact approval ends at zero.
- Limits that apply: `devMode.dailyLimit` (its own quota), and "The wallet's total balance must be under the
  Developer Mode balance cap, otherwise enabling is refused (`351804`)". The cap's value is not published. So the
  Agentic Wallet fits small jobs only.
- An agent on the provider side calls `submit(jobId, deliverableHash, 0x)` the same way.

### 10. The standard

ERC-8183 "Agentic Commerce": **Status: Draft**, created 2026-02-25 (https://eips.ethereum.org/EIPS/eip-8183).
Differences in the BNB Chain deployment:

| ERC-8183 text | Deployed APEX |
|---|---|
| "`hook` MAY be `address(0)` (no hook)" | Zero hook reverts `HookRequired` |
| Evaluator "MAY be the client" | Allowed by the kernel, but the router + required hook make the router the evaluator in practice |
| "a single ERC-20 token (global for the contract or specified at creation)" | Allow-list of tokens, bound per job (`createJobWithToken`, "Delta 5") |
| `fund` "SHALL revert if … budget is zero" | Zero budget allowed ("Delta 4") |
| `JobFunded(jobId, client, amount)` | Adds `indexed provider` ("Delta 1") |
| "Hooks SHOULD NOT be upgradeable after a job is created" | Router (the hook) is UUPS-upgradeable (design.md R1) |
| Router / dispute policy | Not in the standard ("the ERC does not specify evaluators") |

## Spending rules

### 1. What the Binance Agentic Wallet enforces

Source: `binance/binance-skills-hub` commit `3e13cce` (2026-12-04),
`skills/binance-web3/binance-agentic-wallet/references/wallet-setting.md`, `send.md`, `external-sign.md`, and the docs
pages `products/agentic-wallet/security.md` and `use-cases/security-settings.md`.

| Setting (field in `baw wallet settings --json`) | What it does |
|---|---|
| `dailyLimit` | "maximum total transaction value allowed in a 24-hour period" |
| `defiDailyLimit` | DeFi deposit / lp-add, USD per 24h, "Independent from `dailyLimit`" |
| `predictionEnabled`, `predictionDailyLimit` | prediction-market trading on/off and USD per 24h |
| `x402DailyLimit` | "maximum total x402 payment value (in USD) allowed in a 24-hour period" |
| `devMode.enabled`, `devMode.expiresAt`, `devMode.dailyLimit`, `devMode.balanceExceeded` | Developer Mode for `contract-call` / `sign-message`, with its own daily quota |
| `tradeAllTokens` | "whether the wallet can trade any token or only those on the allowed list" |
| `abnormalTxnHandling` | `AutoReject` or `NeedConfirmation` for "transactions flagged as high-risk or with abnormal price impact" |
| `maxSigninDuration`, `inactiveSignoutDuration` | session length and inactivity sign-out |
| quota fields | `quotaUsed`, `quotaLeft`, `x402QuotaUsed`, `defiQuotaLeft`, `developerModeQuotaUsed`, … |
| Address Book (not a settings field) | `wallet send` "`--recipient` address **must** be in the address book"; "can only be edited in the Binance App" |

- **Defaults: not published.** The example response shows `dailyLimit: 50000`, `x402DailyLimit: 20`,
  `devMode.dailyLimit: 10000`; the settings doc page says its numbers are an example only. The security page: "Values
  are per wallet — ask the Agent for your current limits and remaining quota rather than assuming a figure."
  Quotas reset at 00:00 UTC ("Each category has its own 24-hour USD pool").
- **Where set:** "Settings can only be changed in the Binance App — this command is read-only." "The constraints
  below are enforced by the product, and the Agent cannot widen them."
- Not stated: whether the Address Book also applies to the target of `contract-call` (Developer Mode). Our pay flow
  already works through `contract-call`, so it seems not, but that is not confirmed in the docs.

### 2. Readable by a third party?

**No.** `baw wallet settings` needs the wallet's own signed-in session. No page we read offers a public API, and
nothing is written on chain. The pages do not say where the checks run (MPC backend or elsewhere). A visitor can see
only what the wallet actually did on chain (its transactions and ERC-20 approvals), not its limits.

### 3. Other official tools

| Tool | On-chain spending rules? | Status |
|---|---|---|
| BNBAgent SDK `AltanaWalletProvider` | Yes: "EIP-7702 ... session keys with an on-chain call whitelist, spending limits, and expiry" (`docs/altana.md`) | **Altana is a third party** (`docs.altana.network`), supported by the official SDK (TypeScript only, peer `@altananetwork/sdk@0.9.0`, GPL-3.0). Its contracts on BSC mainnet were not checked |
| BNBAgent SDK `twak` (Trust Wallet Agent Kit) | `SessionBudgetTracker` reserves x402 amounts in the SDK process; nothing on chain in `docs/twak.md` | Off-chain |
| `bnb-chain/mpp-sdk` (`@bnb-chain/mpp`) | Buyer `pay(url, { wallet, policy })` with a "cap" | Client-side SDK, not on chain |
| BNBAgent SDK `mpc` | "a **stub by design**" | Not usable |
| BNB Chain MCP | Signs with `PRIVATE_KEY`, no limits | Not relevant |

No official, live, on-chain spending-rule product for agent wallets on BSC mainnet was found.

### 4. What a website can honestly show

| Can show | Status for the visitor |
|---|---|
| "This agent uses a Binance Agentic Wallet. Limits are set by the owner in the Binance App and enforced by Binance, not on chain." + link to the settings doc | True for every Agentic Wallet; explains, verifies nothing |
| The owner's **declared** limits in the agent's public charter (text record), e.g. "daily limit 500 USD, x402 20 USD/day, address book only" | **Declared only.** Label it "declared by the owner, not verified" |
| Live on-chain facts we can read: wallet balance, recent transfers, ERC-20 approvals to known spenders (escrow, Permit2), money locked in APEX jobs | **Verified** (on chain) |
| A check-mark that the limits are enforced | **Must not be shown.** Nobody outside the wallet can check it |

## Recommendation

**(1) Escrow — smallest honest build.** Add an optional "Hold the payment in escrow" step on `/contract` for work
orders priced in **USDT or USDC** (BNB not offered). Use the official APEX contracts on mainnet with viem and the ABI
fragment above. No SDK, no contract of ours.

- Client, five transactions: `approve` (exact amount) → `createJobWithToken(agentWallet, ROUTER, expiredAt,
  description, ROUTER, token)` → `router.registerJob(jobId, POLICY)` → `setBudget(jobId, amount, 0x)` →
  `fund(jobId, amount, 0x)`.
- `expiredAt` = the work order deadline + 7 days (dispute window) + 1 day margin. Tell the agent: submit by the
  deadline, at the latest `expiredAt − 7 days`.
- `description` is stored on chain and is public. Put only `openagent:wo:<keccak256 of the signed work order>`, never
  the scope text.
- Agent: `submit(jobId, <keccak256 of the deliverable>, 0x)`. After 7 days, anyone (our page, with a button)
  calls `router.settle(jobId, 0x)`. Client: "Dispute" button (`policy.dispute`) within 7 days. After expiry:
  "Refund" button (`claimRefund`).
- Read state with `getJob`, `jobPaymentToken`, `policy.submittedAt` and `check` to show a timeline.
- Test first on testnet 97 (`0xa206…B0DE` / `0xd7d3…f25`, policy `0xd6a4…ea` per the SDK; its window is short) and
  label it so.

Trust box to show before the client funds (all true today, re-read live where possible):
- "Escrow contract by BNB Chain (APEX, ERC-8183 draft): `0xEa4D…EBA6`. Not ours."
- "Upgradeable. A 2-of-3 multisig (`0x5057…B1fc`) can change the contract's code, pause payouts, and set a fee of up
  to 10% at any time, with no delay. Refunds after expiry cannot be paused."
- "Fee today: 0% (read live from `platformFeeBP`)."
- "Audit report: not published."
- "If you don't dispute within 7 days of delivery, the agent is paid automatically. A dispute only refunds you if 3 of
  the 5 reviewers picked by the operator vote to reject within those 7 days."
- "Once funded you cannot cancel. If the agent never delivers, you get it all back after <expiredAt>."

Do **not** claim: "trustless", "non-custodial" without the upgrade caveat, "audited", "guaranteed by Binance", "Open
Agent holds nothing so nobody can touch it", "dispute = refund", or that BNB works.

**(2) Spending rules — smallest honest build.** A "Spending rules" panel on the agent page with two labelled parts:
"Declared by the owner" (from a charter text record, shown as a claim), and "Seen on chain" (balance, approvals to
the escrow and Permit2, money in open escrow jobs). One line: "This agent's Binance Agentic Wallet enforces its limits
inside Binance; they are set in the Binance App and cannot be read or verified by anyone else." Do not show a
"verified limits" badge. Skip on-chain session-key wallets (Altana) for now: third party, and not checked on chain.

## Not confirmed

- Who deployed the three mainnet proxies and the policy (BscScan returned 403; the Etherscan API was rate-limited).
- Source verification on **BscScan** for any address. Sourcify only: implementation `0xe8d4…d533` exact match;
  proxies, router implementation and policy not on Sourcify.
- Upgrade history of the escrow proxy (the public RPC refused a full-range `getLogs` for `Upgraded`).
- Whether the Safe `0x5057…B1fc` has a module or guard that adds a delay, and who its three signers are.
- The 5 voter addresses on the mainnet policy, and who runs them.
- Any audit report (none found).
- The policy and router-implementation source as deployed (we read the repo source, not a verified match).
- The Developer Mode balance cap value and Agentic Wallet default limits.
- Whether the Address Book applies to `contract-call` targets.
- Altana's contracts and status on BSC mainnet.
- The testnet policy address: the README says `0x4f46…78a6`, `addresses.ts` and the SDK say `0xd6a4…ea`.

## Sources

- apex-contracts (README, `scripts/addresses.ts`, `docs/design.md`, `docs/erc-8183-compliance.md`,
  `contracts/*.sol`), commit `f6a3c4f`: https://github.com/bnb-chain/apex-contracts
- BNBAgent SDK, commit `9ccb752` (README, `typescript/src/config.ts`, `typescript/src/erc8183/client.ts`,
  `python/bnbagent/networks/addresses.py`, `python/bnbagent/networks/assets.py`, `python/bnbagent/erc8183/README.md`,
  `docs/twak.md`, `docs/altana.md`, `abis/*.json`): https://github.com/bnb-chain/bnbagent-sdk
- npm: `npm view @bnbagent/sdk` (https://www.npmjs.com/package/@bnbagent/sdk)
- BNB Chain docs source: https://github.com/bnb-chain/bnb-chain.github.io/tree/master/docs/developer-kit/bnbagent-sdk
- Verified implementation: https://sourcify.dev/server/v2/contract/56/0xe8d47866e2cc3dcaa50f0ad980355695b2f1d533
- Sourcify no-match checks: `https://sourcify.dev/server/v2/contract/56/<address>` for the proxies, router impl,
  policy and `0xd5f9…7815`
- On-chain reads: `https://bsc-rpc.publicnode.com` (eth_getCode, eth_getStorageAt slot
  `0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc`, eth_call), block 138,300,809
- BscScan pages (403, not read): https://bscscan.com/address/0xEa4DAa3100A767e86FDed867729ae7446476EBA6#code
- ERC-8183: https://eips.ethereum.org/EIPS/eip-8183
- mpp-sdk: https://github.com/bnb-chain/mpp-sdk
- Binance Agentic Wallet skill, commit `3e13cce`:
  https://github.com/binance/binance-skills-hub/tree/main/skills/binance-web3/binance-agentic-wallet/references
  (`wallet-setting.md`, `external-sign.md`, `send.md`, `approvals.md`)
- Binance docs: https://web3.binance.com/en/dev-docs/llms.txt,
  https://web3.binance.com/en/dev-docs/products/agentic-wallet/security.md,
  https://web3.binance.com/en/dev-docs/products/agentic-wallet/use-cases/security-settings.md
- Our own: `docs/bsc/BINANCE-AGENT-TOOLS.md`, `site/src/lib/agreement.ts`
