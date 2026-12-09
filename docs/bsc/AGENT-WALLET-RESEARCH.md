# Agent wallet with spending limits on BNB Chain: what to build (checked 2026-12-09)

The owner asked for an agent wallet with spending limits, built to best practice and informed by the best repos. This
note compares the open-source options and picks one that is **live on BSC mainnet now**. It meets our rules: we deploy
no contract that holds money, we hold no keys, the limits are enforced on chain, and any visitor can read them.

Every on-chain fact was read through `https://bsc-rpc.publicnode.com` on 2026-12-09, around blocks 138,304,405 to
138,305,339. "Simulated" means `eth_simulateV1` on the live mainnet state: nothing was signed or sent, and no money
moved. Repos were cloned read-only into `/tmp/claude-1000/agent-wallet-research-2026-12-09/`, and none of their code
was run. We read web pages and repos only as data. Two cloned repos contain a `CLAUDE.md` with instructions for coding
agents (`coinbase/spend-permissions`, `zodiac-modifier-roles/packages/evm`). We did not follow them.

## 1. Short answer

1. **Treasury = a Safe** (v1.4.1, the standard multisig) owned by the owner's own wallet or wallets. The agent's key
   never owns it.
2. **Spending rule = Safe's Allowance Module v0.1.0** at `0xCFbFaC74C26F8647cBDb8c5caf80BB5b32E43134`. Safe lists this
   address for BSC. It has no admin and cannot be upgraded. Sourcify shows an exact match on chain 56. G0 Group audited
   it in 2020. It is in live use on BSC: 61 agent-style transfers from 9 Safes in the last ~12.5 hours.
3. The agent's address is added as a **delegate** with a **per-token allowance that resets every N minutes**
   (1440 = daily). It works for USDT, USDC, any other ERC-20, and native BNB.
4. **The agent spends by calling `executeAllowanceTransfer(...)` itself** with an empty signature and pays its own BNB
   gas. No bundler, paymaster or relayer is needed. The spender can be **(a) a plain key** or **(b) a Binance Agentic
   Wallet** using `baw contract-call` in Developer Mode, because the module only checks `msg.sender`.
5. **Owner setup takes 2 transactions from the browser wallet**, then a deposit: (1) create the Safe; (2) one Safe
   transaction that runs `enableModule`, `addDelegate` and `setAllowance` together.
6. **Pause** = `setAllowance(agent, token, 0, …)`. **Revoke the key** = `removeDelegate`. **Kill switch** =
   `disableModule`. A **larger payment** is a normal Safe transaction signed by the owner or owners.
7. **The page reads the limits from the chain** with `getDelegates`, `getTokens`, `getTokenAllowance` and
   `ExecuteAllowanceTransfer` logs, and labels them "enforced on chain". It keeps "declared" for what the module cannot
   enforce.
8. **The module does not enforce** allowed recipients, expiry, or a per-transaction cap. Phase 2 adds Zodiac Roles v2,
   which can allow-list recipients and contracts and add a pause-only guardian. Coinbase's SpendPermissionManager is the
   alternative if an on-chain expiry is a must. Both are already on BSC.
9. Open Agent deploys nothing and holds nothing. Every step is the owner's own wallet transaction.
10. Tested: the full flow was simulated on mainnet state (§4.6), the ABI block was checked against the deployed ABI,
    and the reads were run against a real BSC Safe.

## 2. Best practices for an agent wallet

Ranked. "Best at it" names the project that does it best among those we read.

### Must have

| Practice | Why | Best at it |
|---|---|---|
| **Separate treasury from the hot spending key** | A leaked agent key must not mean a lost treasury | Safe + Allowance Module: funds stay in the Safe, and the key only holds a right to pull a capped amount |
| **Least privilege: one capability, not "owner"** | The key should only be able to make capped transfers | Coinbase SpendPermissionManager ("does **not** enable apps to make arbitrary external calls"), Allowance Module (transfers only) |
| **Per-token cap per period, enforced on chain** | The core limit. It must hold even if the agent's software is compromised | All on-chain candidates. Allowance Module: `amount` per `resetTimeMin` |
| **Limits readable by anyone** | Our page must show proof, not claims | Allowance Module: you can list everything from the Safe address alone (`getDelegates` → `getTokens` → `getTokenAllowance`) |
| **One-click pause, and revoke** | Stop spending in one transaction, without moving funds | AgentFlare's console (one switch). On chain: `setAllowance(...,0)`, `removeDelegate`, `disableModule` |
| **A bigger path that needs the human** | Small spends are automatic, large ones need the owner's signature | Safe: the module is the small path, and the Safe's own owners/threshold are the big path |
| **No unlimited ERC-20 approvals** | Unlimited approvals are the classic drain route | The Allowance Module needs **no** approval: the Safe itself calls `transfer` |
| **Public audit trail** | Every spend is visible and attributable | Allowance Module `ExecuteAllowanceTransfer(safe indexed, delegate, token, to, value, nonce)` |

### Should have

| Practice | Why | Best at it |
|---|---|---|
| **Allow-listed recipients / contracts / functions** | A stolen key cannot pay itself | Zodiac Roles v2 (conditions per parameter); AgentFlare/JAW `calls: {target, selector}` (max 8) |
| **Expiry of the agent's permission** | Forgotten keys stop working by themselves | Coinbase SpendPermissionManager `start`/`end`; AgentFlare: permission ends at the name's lease, at most 30 days |
| **Key rotation** | Keys leak over time | Allowance Module: `removeDelegate` old + `addDelegate` new. Show the key's age on the page |
| **Guardian can switch off, never on** | A teammate or monitor bot can stop a bad agent but cannot widen limits | AgentFlare `AgentflareRegistrar` guardians; on Safe, Zodiac Roles can scope a role to `setAllowance(…, 0)` only (Phase 2) |
| **Sane maximums in the UI** | Stops typos such as 1,000,000 instead of 1,000 | AgentFlare `MAX_CAP` (1 ETH or 1000 USDC a day) |
| **Friendly pre-check before the chain refuses** | Clear message instead of a revert | AgentFlare `checkAppCap` ("over this app's … per day limit (… already spent)") |
| **Bounded gas for the agent key** | The key needs gas, but should not hold much | AgentFlare sends a bounded top-up. On Safe, a small **BNB allowance** to the agent does the same, enforced |

### Nice to have

| Practice | Why | Best at it |
|---|---|---|
| Alerts on each spend | The owner sees spending at once | Off chain. Our inbox (`<agent>@openagent.ing`) could receive them later |
| Per-app sub-keys with their own caps | One leaked app does not drain the others | AgentFlare: each connected app gets its own session key and caps |
| Payment budgets for x402 | Pay-per-call APIs | Binance `x402DailyLimit`, `@bnb-chain/mpp` "cap": **off chain**, so not verifiable |
| Gasless agent (relayer pays) | The agent key holds no BNB | Allowance Module signatures + `payment` refund, or ERC-4337 paymaster (Phase 2) |

## 3. Candidates compared

GitHub numbers are from the GitHub API (no token) on 2026-12-09. "Pushed" is the last push to the repo.

| Candidate | On BSC 56? | Limits it can enforce | Where | Visitor reads limits? | Spender = Agentic Wallet? | Bundler? | Audit | Admin / upgrade | Fit |
|---|---|---|---|---|---|---|---|---|---|
| **Safe + Allowance Module v0.1.0** | **Yes**, official list, Sourcify exact | per-token amount per period (minutes), native + ERC-20; delegate list | **On chain** | **Yes, from the Safe address alone** | **Yes** (`msg.sender`) | No | G0 Group, Oct 2020 | None / no | **Phase 1** |
| Coinbase Smart Wallet + SpendPermissionManager | **Yes**, Sourcify exact (manager) | per-token allowance per period, start, **end (expiry)**, revoke | On chain | Only with the permission struct (account not indexed in `Approved` event) | Yes (`spend` checks `msg.sender == spender`) | No | Cantina/Spearbit ×3 (Oct–Dec 2024) | None / no | Alternative if expiry is a must |
| Zodiac Roles Modifier v2 (on a Safe) | **Yes** (mastercopy, Sourcify "match") | functions, targets, parameter conditions (recipient allow-list), allowances with refill | On chain | Allowances yes (`allowances(key)`); conditions via events/subgraph | Yes (`execTransactionWithRole`) | No | G0 Group 2023 ×2, Omniscia 2023 ×2 | Owner = the Safe | Phase 2 |
| MetaMask Delegation Framework | **Yes** (repo lists BSC; Sourcify exact) | caveats: period transfer, targets, methods, timestamps, call count, redeemer | On chain | **No**: delegations are signed off chain; enforcers need the delegation terms | Yes (`redeemDelegations`) | No | Consensys Diligence ×5, Cyfrin ×9 (file names) | DeleGator account | Not now |
| ERC-4337/7579 session keys (ZeroDev Kernel, Rhinestone Smart Sessions, Biconomy Nexus, Alchemy MA) | EntryPoint v0.6/0.7/0.8 and Kernel v3.0 have code on BSC | rich per-session policies | On chain | Partly (validator storage, per vendor) | Agentic Wallet cannot sign UserOps (not confirmed) | **Yes** | per vendor, not read | per vendor | Phase 2 |
| Altana (named in BNBAgent SDK) | KeyStore has code; **not on Sourcify** (their docs say BscScan exact) | session calls + spend limits + expiry | On chain (KeyStore) | Yes, via KeyStore (claimed) | Not a fit: the admin is a passkey, and execution goes through Altana's relay | Relay | CertiK, 15 Jul 2026 (KeyStore only) | not checked | No: fails "owner's injected wallet signs" |
| JAW (AgentFlare's wallet) | **Yes**: `JustaPermissionManager` Sourcify exact | per-token caps per period, allowed calls, expiry | On chain | Needs the permission (relay-indexed) | Probably (spender-originated) – not tested | No | none found | not checked | Ideas only |
| Provider policy engines: Binance Agentic Wallet, Coinbase CDP/AgentKit, Turnkey, Privy, Crossmint, Circle, Lit/Vincent | n/a | rich | **Provider servers / their network** | **No** | – | – | – | provider | "Declared" only |
| x402 budgets: `@bnb-chain/mpp` cap, Binance `x402DailyLimit` | n/a | spend per period | **Client SDK / Binance** | **No** | – | – | – | – | "Declared" only |

### 3.1 Safe + Allowance Module (recommended)

- Repo: https://github.com/safe-fndn/safe-modules (moved from `safe-global`), 199★, pushed 2026-11-11, LGPL-3.0,
  `modules/allowances`. Addresses: https://github.com/safe-global/safe-modules-deployments (commit `b4fec0f`,
  2026-12-02) `src/assets/allowance-module/v0.1.0/allowance-module.json` lists network **56 →
  `0xCFbFaC74C26F8647cBDb8c5caf80BB5b32E43134`**. v0.1.1 (`0xAA46…091C`) lists 58 networks but **not 56**.
- On BSC: code 15,003 bytes, the **same bytecode hash as on Ethereum and Base**. Sourcify chain 56: **exact match**,
  name `AllowanceModule`, solc 0.7.4, deployer `0x1aa7451DD11b8cb16AC089ED7fE05eFa00100A6A`, block 12,106,342, tx
  `0x0a309b23ba3c5aacb3915ef9d389fc68b8d5bd2d7a059bb70f1724821734f3fa`. `NAME()` = "Allowance Module", `VERSION()` =
  "0.1.0". There is no owner, no admin function and no proxy, so it **cannot be upgraded**.
- v0.1.1 also has code on BSC (14,908 bytes, same hash as Ethereum/Base), but it is not on Sourcify for 56 and not in
  Safe's list for 56. v1.0.0 (`0x691f…E331`, audited by Certora and Nethermind) has **no code on BSC**.
- Live use on BSC: in the last 100,000 blocks (~12.5 h), **61 `ExecuteAllowanceTransfer` and 1 `SetAllowance`** from
  **9 distinct Safes**. Example `0x744d…4b04`: Safe v1.4.1, 2-of-3, one delegate with **8,000 USDT per 1440 minutes**,
  2,349 USDT spent so far today, nonce 5,931.
- What it limits: per (Safe, delegate, token): `amount` (uint96) per `resetTimeMin` (uint16 minutes, so at most
  ~45.5 days). `resetTimeMin = 0` gives a one-time allowance. It does **not** limit the recipient, the size of one
  transaction (beyond the allowance), or how long the delegate stays valid.
- How the agent spends: `executeAllowanceTransfer(safe, token, to, amount, paymentToken, payment, delegate,
  signature)`. With `signature = 0x` the module uses `msg.sender` as the signer. The delegate pays gas. `payment`
  (refund to `tx.origin`) must be 0.
- Audit: `modules/allowances/docs/v0.1.0/audit-report-g0.md` (G0 Group, October 2020, "All found issues have been
  fixed"). v0.1.1: Ackee (`docs/v0.1.1/audit-report-ackee.pdf`, not opened). v1.0.0: Certora + Nethermind.
- **Known issues fixed only in v1.0.0** (CHANGELOG): (1) nonce overflow could let **signed** transfers be replayed.
  We never use signatures, only `msg.sender`, so this does not apply. (2) Tokens that return `false` instead of
  reverting could update `spent` without moving money. **On BSC, USDT and USDC revert** (simulated: "Could not
  execute token transfer"), so this does not apply to them. (3) A `removeDelegate` key collision.
- Safe core: SafeL2 v1.4.1 `0x29fc…C762`, ProxyFactory `0x4e1D…ec67`, MultiSendCallOnly `0x9641…02e2`,
  CompatibilityFallbackHandler `0xfd07…Ec99`, all "canonical" in `safe-global/safe-deployments` (commit `9884ff9`).
  On Sourcify 56 the singleton, factory and MultiSendCallOnly are exact matches (fallback handler not checked there).
  Safe audit reports are in `safe-fndn/safe-smart-account/docs` (`Safe_Audit_Report_1_4_0.pdf`,
  `Safe_Library_Contracts_Audit_Report_1_4_1.pdf`; not opened). safe-smart-account: 2,196★, pushed 2026-12-08.
- Integration effort: small. About 18 ABI lines (below), viem only, no new dependency.

### 3.2 Coinbase Smart Wallet + SpendPermissionManager

- Repos: https://github.com/coinbase/spend-permissions (53★, pushed 2026-03-24, MIT, commit `e0004e6`) and
  https://github.com/coinbase/smart-wallet (491★, pushed 2026-07-17, MIT). The README lists mainnets including
  "Binance Smart Chain".
- On BSC: `SpendPermissionManager` `0xf85210B21cC50302F477BA56686d2019dC9b67Ad`, 12,610 bytes, **Sourcify exact
  match** (solc 0.8.28, deployer `0xBE0A2722e938ff25273a6a3ba8A8c3643Fe4fEe8`, block 44,738,798). Its hash differs per
  chain while the length is the same (cached EIP-712 domain). Smart Wallet factory `0x0BA5…428a` and implementation
  `0x0001…9E72` have **the same bytecode hash on BSC, Base and Ethereum**, but are not on Sourcify for 56.
- Limits: one token per permission, `allowance` per `period` seconds, `start`, **`end`** (on-chain expiry), `revoke`
  by the account, `revokeAsSpender`. No recipient choice: `spend` always pays **the spender**, so the agent pulls into
  its own hot wallet and pays from there.
- Setup needs a **Coinbase Smart Wallet** as the treasury. The owner's EOA can call `execute`/`executeBatch` itself
  (`onlyEntryPointOrOwner` → `isOwnerAddress(msg.sender)`), so no bundler is needed. The manager is added **as an
  owner** of the wallet. Its code is immutable and only moves tokens under a valid permission, but it is a full owner.
- Visitor reads: `isValid(perm)`, `getCurrentPeriod(perm) → (start, end, spend)`. Each needs **the full struct**. The
  `SpendPermissionApproved(hash indexed, perm)` event does not index the account, so we would have to store the struct
  in a record, then verify it.
- Simulated on BSC state (§4.6): create wallet → add manager + approve 50 USDT/day for 30 days → spend 30 ✔ → spend
  30 more ✘ → revoke ✔ → spend ✘. The agent received 30 USDT.
- Audits (README): Cantina/Spearbit private audits 2024-10-29 and 2024-12-10, public competition 2024-11. Smart
  Wallet audits: not opened.

### 3.3 Zodiac Roles Modifier v2

- Repo: https://github.com/zodiaceco/zodiac-modifier-roles (moved from `gnosisguild`), 144★, pushed 2026-12-08,
  commit `ef77947`. The repo's `LICENSE.md` is now **BUSL-1.1 for "Roles Modifier v3"** (change date 2030-03-01). The
  Roles app (off chain) gates some features behind a subscription (`enforceLicenseTerms.ts`).
- On BSC: v2 mastercopy `0x9646fDAD06d3e24444381f44362a3B0eB343D337` (24,401 bytes, same hash as Ethereum/Base;
  Sourcify 56 **"match"** (partial), deployer `0xC0586Ccc0CF9931D9c1FDDb3C51EA9b80670d771`). ModuleProxyFactory
  `0x0000…a236` has code. A Safe gets its own Roles clone through that factory. The clone holds no funds and is
  deployed by the owner's wallet.
- Limits: per role, the allowed targets, functions and **parameter conditions** (e.g. `transfer(to ∈ list, amount
  WithinAllowance)`). Allowances `{refill, maxRefill, period, balance, timestamp}` are readable with
  `allowances(bytes32)`.
- Audits (file names in `packages/evm/docs`): G0 Group Apr 2023, Omniscia May 2023, Omniscia v2.1 Nov 2023, G0 Group
  v2.1 Nov 2023, ComeDuCrest v3 Oct 2026. Which v2 build the mastercopy is: not confirmed.
- Effort: medium to high. Conditions are a tree, and reading them back for display needs events or Zodiac's
  subgraph. **Not simulated.**

### 3.4 MetaMask Delegation Framework (ERC-7710)

- Repo: https://github.com/MetaMask/delegation-framework, 233★, pushed 2026-12-08, MIT/Apache-2.0, commit `b4b8c41`.
  `documents/Deployments.md` lists "Binance Smart Chain", and `broadcast/*/56/` has the runs.
- On BSC: DelegationManager `0xdb9B1e94B5b69Df7e401DDbedE43491141047dB3` (Sourcify exact, deployer
  `0xB0403B32f54d0Bd752113f4009e8B534C6669f44`); ERC20PeriodTransferEnforcer `0x474e…39ab`,
  NativeTokenPeriodTransferEnforcer `0x9bc0…6bd9`, AllowedTargetsEnforcer `0x7f20…4eeb`, TimestampEnforcer
  `0x1046…c069`, HybridDeleGator `0x48db…fec4`, EIP7702StatelessDeleGator `0x63c0…e32b`, SimpleFactory `0x69aa…c77c`
  (all have code).
- Why not now: a delegation is **signed off chain** and held by the delegate. Enforcers keep only the spend counters,
  keyed by delegation hash, and need the `terms` to answer (`getAvailableAmount(hash, manager, terms)`). A visitor
  cannot discover or read the limits without us publishing the signed delegation. Audits (file names): Consensys
  Diligence Jun 2024 to Apr 2025, Cyfrin Mar 2025 to Oct 2026.

### 3.5 ERC-4337 / ERC-7579 smart accounts with session keys

- ZeroDev Kernel (https://github.com/zerodevapp/kernel, 262★, pushed 2026-12-05): v3.0 MetaFactory `0xd703…42d5`,
  Factory `0x6723…D22f`, Kernel `0x94F0…7D27` and ECDSA Validator `0x8104…1c43` have code on BSC. Rhinestone Smart
  Sessions (https://github.com/erc7579/smartsessions, 61★, pushed 2025-10-15), Biconomy Nexus (60★, MIT), Alchemy
  Modular Account (146★, GPL-3.0): not checked on BSC.
- EntryPoint v0.6 `0x5FF1…2789`, v0.7 `0x0000…a032` and v0.8 `0x4337…f108` all have code on BSC. Safe4337Module
  v0.3.0 `0x75cf…c226` too.
- Why not now: the agent acts through UserOperations, so we need **a bundler** (a third-party service and a new
  provider for us). A Binance Agentic Wallet cannot submit UserOps. Whether `baw sign-message` could sign a v0.8
  EIP-712 UserOp hash is not confirmed. **Not simulated.**

### 3.6 Altana

- https://github.com/altananetwork/altana-sdk, 4★, pushed 2026-11-23, Apache-2.0, commit `dd71127`.
  `packages/wallet/src/config.ts` → `BNB.keyStore = 0x6572427ED530BadcF7375Cf9A4709D8d2b0E7E0a`,
  `keyStoreController = 0x0834Ee2C9BdC3E3efF0a2dC34393D4B0e546A555`, `relayUrl = https://relay.altana.network`. Both
  have code on BSC (8,756 and 3,609 bytes). **Neither is on Sourcify 56.** Their audits page says BscScan exact match
  (not checked; BscScan blocked us earlier).
- Audit: "audited by CertiK, completed 15 July 2026", scope `KeyStore.sol` + `KeyStoreCacheOPStack.sol` + six files.
  The account contracts come from Porto ("The Altana SDK builds on Porto"). Their audit status was not read.
- Why not: their own guide says "Extension wallets refuse the signatures a 7702 smart account needs", so the admin is
  a **passkey**, not the owner's injected wallet. Execution goes through **Altana's relay**, and "every transaction's
  relay fee is paid out of the session's spend cap".

### 3.7 AgentFlare (local clone, the owner likes it)

`/mnt/HC_Volume_105716821/vgits/ref-agentic-markets-2026-12/agentflare`, commit `3c602c7` (2026-12-06). Runs on
Sepolia and Base Sepolia only.

- **Wallet**: a JAW passkey smart account (`@jaw.id/core` 1.19.0, Apache-2.0, repo `JustaLab-co/jaw-mono` 6★). The
  owner calls `PermissionsManager.approve({account, spender, start, end, salt, calls[], spends[]})`
  (`backend/src/app-keys.ts`). `JustaPermissionManager` is at `0xf1b40E3D5701C04d86F7828f0EB367B9C90901D8` and its
  factory at `0x5803c076563C85799989d42Fc00292A8aE52fa9E`. **Both are on BSC with Sourcify exact matches** (deployer
  `0x1ff1fc4Cc24B67db579fD76b3A4f22008EEeB21b`). No audit was found in the package.
- **Per-app daily caps**: each connected app gets its own session key with `spends: [{token, allowance, unit: "day"}]`
  for ETH and/or USDC, capped by `MAX_CAP = { ETH: 1, USDC: 1000 }`. A reconnected app "starts its new caps from
  zero, as on-chain".
- **Allowed calls**: by default only plain ETH sends and USDC `transfer`. "Customize allowed calls" allows up to 8
  `{target, selector}` pairs.
- **Expiry**: an app key lasts `APP_KEY_DAYS = 30`. The agent-wide allowance ends at `min(lease expiry, now + 30 days)`
  ("Ends with the lease … then the agent must be granted again").
- **Pause / kill switch**: `revoke_agent` revokes the agent key's ENS role on chain ("every app is refused and inbound
  mail bounces"). Guardians "can switch the agent off, never on". When the name's **lease** lapses, "it stops resolving
  and every call is refused".
- **Gas**: a bounded top-up to the session key (`KEY_GAS_PAYMENTS = 25`, min 0.0001 / max 0.005 ETH).
- **Console**: a policy table ("Spend native ETH / Remaining this period / Valid until"), a payments table (time, to,
  amount, memo, status, tx link), "Revoke allowance", "Top up agent key gas" and "Publish in ENS" (writes the wallet as
  a public record).
- **Not for us as is**: AgentFlare's server **holds the session keys** (sealed with a server secret, `newAppKey`). That
  breaks our "no server-held keys" rule. We take the ideas, not the custody model.

### 3.8 Provider-side engines and x402 budgets

Binance Agentic Wallet (limits set in the Binance App and read only by the holder; see BINANCE-ESCROW-AND-LIMITS.md),
Coinbase AgentKit (https://github.com/coinbase/agentkit, 1,368★, pushed 2026-12-07), Turnkey, Privy, Crossmint,
Circle and Lit/Vincent all enforce policy **off chain**: on the provider's servers, in its enclave, or on its own
network. `@bnb-chain/mpp` "cap" and Binance `x402DailyLimit` are client-side or Binance-side. None of these is readable
by a visitor through `eth_call`. On our page they can only be **declared**. Their docs were not opened in this round.

## 4. Recommended build

### Phase 1: ship now on BSC mainnet

#### 4.1 Contracts (BSC 56)

| Contract | Address | Deployed by (Sourcify) | Upgradeable | Audited |
|---|---|---|---|---|
| Allowance Module v0.1.0 | `0xCFbFaC74C26F8647cBDb8c5caf80BB5b32E43134` | `0x1aa7…0A6A` (Safe's listed address; identity of the key not confirmed) | **No**, no admin | G0 Group, Oct 2020 |
| SafeL2 v1.4.1 (singleton) | `0x29fcB43b46531BcA003ddC8FCB67FFE91900C762` | `0xC7D2…959c` | Proxies point to it; only a Safe's own owners can change their Safe | 1.4.0 report + 1.4.1 libraries report in repo (not opened) |
| SafeProxyFactory v1.4.1 | `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67` | `0x1083…69E4` | No | as above |
| MultiSendCallOnly v1.4.1 | `0x9641d764fc13c8B624c04430C7356C1C7C8102e2` | `0x1083…69E4` | No | as above |
| CompatibilityFallbackHandler v1.4.1 | `0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99` | not checked | No | as above |

The new Safe is a proxy created **by the owner's own wallet** through Safe's official factory. It holds the money, and
only its owners control it. Open Agent deploys nothing.

#### 4.2 Owner setup, as wallet transactions

| # | Who signs | `to` | Call |
|---|---|---|---|
| 1 | owner (injected wallet) | ProxyFactory | `createProxyWithNonce(SafeL2, setup([owner], 1, 0x0, 0x, fallbackHandler, 0x0, 0, 0x0), saltNonce)`. The Safe address comes from the `ProxyCreation` log, or predict it with CREATE2 |
| 2 | owner | the Safe | `execTransaction(MultiSendCallOnly, 0, multiSend(batch), 1 /*DELEGATECALL*/, 0, 0, 0, 0x0, 0x0, sig)`. The batch: `safe.enableModule(MODULE)`; `MODULE.addDelegate(agent)`; `MODULE.setAllowance(agent, USDT, cap, 1440, 0)`; optionally `setAllowance(agent, USDC, …)` and a small `setAllowance(agent, 0x0 /*BNB*/, gasCap, 1440, 0)` so the agent can pay its own gas |
| 3 | owner | USDT / USDC, or the Safe for BNB | `transfer(safe, amount)`. Deposit only what the agent needs for a few periods |

- `sig` for a 1-of-1 Safe whose owner is the sender: `r = owner address (32 bytes), s = 0, v = 1`. Safe accepts this
  "approved by `msg.sender`" form, so there is no extra signature prompt.
- **Existing multisig Safe**: step 2 only. Every owner either signs in Safe{Wallet}, or calls `approveHash(txHash)`
  from their own wallet, and the last owner executes with `v = 1` entries for all of them (sorted by address).
- **An Agentic Wallet as owner** is possible: the same calls through `baw contract-call` in Developer Mode. We do not
  recommend it: keep the owner a wallet that does not run the agent.
- Amounts: USDT, USDC and BNB all have 18 decimals on BSC, and the maximum is uint96 (≈ 79 billion tokens).
- `resetTimeMin`: 1440 = daily, 10080 = weekly, at most 65,535 (≈ 45.5 days). `resetBaseMin` = 0 starts the period
  now. Set it to a past minute to align resets, e.g. to 00:00 UTC.

#### 4.3 The agent's spend call

```
MODULE.executeAllowanceTransfer(safe, token, to, amount, 0x0000000000000000000000000000000000000000, 0, agent, 0x)
```

- **Plain key**: `walletClient.writeContract(...)` from the agent's process. The agent pays gas in BNB.
- **Binance Agentic Wallet**: `baw contract-call preview --binanceChainId 56 --from <agent> --to
  0xCFbFaC74C26F8647cBDb8c5caf80BB5b32E43134 --value 0 --inputData <encodeFunctionData(...)> --json`, then `baw
  contract-call execute --requestId <id> --json`. Developer Mode is required, the same as for our existing pay flow.
- `to` can be any address, including the APEX escrow (`0xEa4D…EBA6`) or a merchant. The money moves straight from the
  Safe, with no approval needed.

#### 4.4 Pause, change, revoke (owner, each one Safe transaction)

| Action | Call inside `execTransaction` (operation 0) |
|---|---|
| Change the limit | `MODULE.setAllowance(agent, token, newAmount, resetTimeMin, 0)` (keeps `spent`) |
| **Pause** one token | `MODULE.setAllowance(agent, token, 0, resetTimeMin, 0)`. Resume = set it back |
| Clear today's spend | `MODULE.resetAllowance(agent, token)` |
| Remove one token | `MODULE.deleteAllowance(agent, token)` |
| **Revoke / rotate the key** | `MODULE.removeDelegate(agent, true)`, then `addDelegate(newAgent)` + `setAllowance(...)` |
| **Kill switch** (all delegates) | `safe.disableModule(prevModule, MODULE)`. `prevModule` = `0x…01` if it is the first module (read `getModulesPaginated`) |
| Big payment | a normal Safe transaction by the owner or owners: not through the allowance |

#### 4.5 What our page reads (all plain `eth_call`s, no wallet)

1. The Safe: from a charter record (e.g. `treasury`). Then **verify on chain** that the agent's address is a delegate
   of that Safe, so the record only points and the chain proves.
2. `safe.isModuleEnabled(MODULE)`, `safe.getOwners()`, `safe.getThreshold()`.
3. `MODULE.getDelegates(safe, 0, 50) → (address[] results, uint48 next)`.
4. For each delegate: `MODULE.getTokens(safe, delegate) → address[]`.
5. For each token: `MODULE.getTokenAllowance(safe, delegate, token) → uint256[5] = [amount, spent, resetTimeMin,
   lastResetMin, nonce]`. The module already applies a due reset in this read, so `spent` is current. Left = `amount −
   spent`. Next reset = `(lastResetMin + resetTimeMin) × 60` seconds. Transfers so far = `nonce − 1`. Paused = `amount
   == 0`.
6. Safe balances: the existing `readTreasury(safe)` multicall.
7. Recent spends: `getLogs` for `ExecuteAllowanceTransfer` with `args: { safe }` (topic 1 is indexed). publicnode caps
   a range at 10k blocks (≈ 75 min at today's ~0.45 s blocks), so page with the chunking pattern in
   `site/src/lib/bsc/logs.ts`. A 50k-block range failed in our test, and 5k worked.

#### 4.6 Tests run

**Live reads** of the ABI block below against the real Safe `0x744d0aead656cc977d9e0c68afbcffb63d0b4b04`:
`VERSION() = "0.1.0"`, module enabled, 3 owners, threshold 2, one delegate `0xBE34…5c51`, USDT allowance
8,000/1440 min, `spent` 2,349.34, `left` 5,650.66, next reset 2026-12-09T17:51Z, and 6 `ExecuteAllowanceTransfer` logs
in the last 10k blocks, decoded. All 18 module fragments matched selectors in the **deployed** ABI (from Sourcify).

**Simulation 1** (Safe flow, `eth_simulateV1`, made-up owner/agent/payee addresses, a USDT holder standing in for the
owner's deposit):

| # | Step | Result | Gas |
|---|---|---|---|
| 1 | owner: create Safe (1-of-1) | success | 258,931 |
| 2 | owner: enableModule + addDelegate + 50 USDT/day (one tx) | success | 260,634 |
| 3 | deposit 100 USDT | success | 51,615 |
| 4 | read `getTokenAllowance` | `[50e18, 0, 1440, …, 1]` | – |
| 5 | agent: spend 30 USDT | success | 88,673 |
| 6 | agent: spend 30 more (over 50) | **revert** "newSpent > allowance.spent && newSpent <= allowance.amount" | – |
| 7 | a stranger spends "as the agent" | **revert** "expectedDelegate == signer && …" | – |
| 8 | owner: raise to 80/day | success | 72,850 |
| 9 | agent: spend 30 (now 60 of 80) | success | 71,573 |
| 10 | owner: pause (allowance 0) | success | 72,766 |
| 11 | agent: spend 1 while paused | **revert** | – |
| 12 | owner: removeDelegate | success | 76,911 |
| 13 | agent: spend after removal | **revert** | – |
| 14 | owner: disableModule | success | 62,805 |
| 15 | payee balance | 60 USDT | – |

**Simulation 2** (edge cases): the allowance is above the Safe's balance, so a 200 USDT spend from a Safe holding 100
**reverts** ("Could not execute token transfer"). USDC with no balance **reverts**. A native BNB allowance of 0.5/day:
spending 0.2 works, and 0.4 more reverts.

**Simulation 3** (Coinbase alternative): described in §3.2. All steps behaved as expected.

Cost: `eth_gasPrice` was 0.05 gwei. The owner's setup (steps 1+2) ≈ 520k gas ≈ 0.000026 BNB, and one agent spend ≈
72–89k gas ≈ 0.000004 BNB.

The simulation scripts are in the session scratchpad (`sim.mjs`, `sim2.mjs`, `simcb.mjs`, `testabi.mjs`). They are not
in the repo.

#### 4.7 ABI fragments (tested above), ready to paste

```ts
import { parseAbi } from 'viem'

// BSC mainnet (56). Safe v1.4.1 + Allowance Module v0.1.0. Sources: safe-global/safe-deployments (v1.4.1 canonical),
// safe-global/safe-modules-deployments (allowance-module v0.1.0, network 56). Read and simulated 2026-12-09.
export const SAFE_BSC = {
  allowanceModule: '0xCFbFaC74C26F8647cBDb8c5caf80BB5b32E43134', // v0.1.0, no admin, not upgradeable, Sourcify exact match
  safeL2Singleton: '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762', // SafeL2 v1.4.1
  proxyFactory: '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67', // SafeProxyFactory v1.4.1
  fallbackHandler: '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99', // CompatibilityFallbackHandler v1.4.1
  multiSendCallOnly: '0x9641d764fc13c8B624c04430C7356C1C7C8102e2', // MultiSendCallOnly v1.4.1
} as const
export const SENTINEL = '0x0000000000000000000000000000000000000001' // Safe's linked-list head, for disableModule / getModulesPaginated
export const NATIVE = '0x0000000000000000000000000000000000000000' // the Allowance Module's token for BNB

export const safeProxyFactoryAbi = parseAbi([
  'function createProxyWithNonce(address singleton, bytes initializer, uint256 saltNonce) returns (address proxy)',
  'function proxyCreationCode() pure returns (bytes)',
  'event ProxyCreation(address indexed proxy, address singleton)',
])

export const safeAbi = parseAbi([
  'function setup(address[] owners, uint256 threshold, address to, bytes data, address fallbackHandler, address paymentToken, uint256 payment, address paymentReceiver)',
  'function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures) payable returns (bool success)',
  'function enableModule(address module)',
  'function disableModule(address prevModule, address module)',
  'function isModuleEnabled(address module) view returns (bool)',
  'function getModulesPaginated(address start, uint256 pageSize) view returns (address[] array, address next)',
  'function getOwners() view returns (address[])',
  'function getThreshold() view returns (uint256)',
  'function nonce() view returns (uint256)',
  'function VERSION() view returns (string)',
  'event ExecutionSuccess(bytes32 indexed txHash, uint256 payment)',
])

export const multiSendAbi = parseAbi(['function multiSend(bytes transactions) payable'])

export const allowanceModuleAbi = parseAbi([
  // owner, called by the Safe (inside execTransaction)
  'function addDelegate(address delegate)',
  'function removeDelegate(address delegate, bool removeAllowances)',
  'function setAllowance(address delegate, address token, uint96 allowanceAmount, uint16 resetTimeMin, uint32 resetBaseMin)',
  'function resetAllowance(address delegate, address token)',
  'function deleteAllowance(address delegate, address token)',
  // agent: msg.sender = delegate, empty signature
  'function executeAllowanceTransfer(address safe, address token, address to, uint96 amount, address paymentToken, uint96 payment, address delegate, bytes signature)',
  // anyone
  'function getDelegates(address safe, uint48 start, uint8 pageSize) view returns (address[] results, uint48 next)',
  'function getTokens(address safe, address delegate) view returns (address[])',
  'function getTokenAllowance(address safe, address delegate, address token) view returns (uint256[5])', // [amount, spent, resetTimeMin, lastResetMin, nonce]
  'function NAME() view returns (string)',
  'function VERSION() view returns (string)',
  'event AddDelegate(address indexed safe, address delegate)',
  'event RemoveDelegate(address indexed safe, address delegate)',
  'event SetAllowance(address indexed safe, address delegate, address token, uint96 allowanceAmount, uint16 resetTime)',
  'event ResetAllowance(address indexed safe, address delegate, address token)',
  'event DeleteAllowance(address indexed safe, address delegate, address token)',
  'event ExecuteAllowanceTransfer(address indexed safe, address delegate, address token, address to, uint96 value, uint16 nonce)',
  'event PayAllowanceTransfer(address indexed safe, address delegate, address paymentToken, address paymentReceiver, uint96 payment)',
])
```

Encoding helpers used in the simulation (same viem calls):

```ts
import { concat, encodeFunctionData, encodePacked, pad, type Address, type Hex } from 'viem'

// One MultiSend entry: operation 0 (CALL), to, value 0, data length, data.
const packCall = (to: Address, data: Hex) =>
  encodePacked(['uint8', 'address', 'uint256', 'uint256', 'bytes'], [0, to, 0n, BigInt((data.length - 2) / 2), data])
// Signature a Safe accepts when msg.sender is an owner: r = owner, s = 0, v = 1.
const senderSig = (owner: Address) => concat([pad(owner), pad('0x0'), '0x01'])
// Step 2 calldata, sent by the owner to the Safe.
const setupData = (safe: Address, owner: Address, agent: Address, token: Address, perDay: bigint) =>
  encodeFunctionData({ abi: safeAbi, functionName: 'execTransaction', args: [SAFE_BSC.multiSendCallOnly, 0n,
    encodeFunctionData({ abi: multiSendAbi, functionName: 'multiSend', args: [concat([
      packCall(safe, encodeFunctionData({ abi: safeAbi, functionName: 'enableModule', args: [SAFE_BSC.allowanceModule] })),
      packCall(SAFE_BSC.allowanceModule, encodeFunctionData({ abi: allowanceModuleAbi, functionName: 'addDelegate', args: [agent] })),
      packCall(SAFE_BSC.allowanceModule, encodeFunctionData({ abi: allowanceModuleAbi, functionName: 'setAllowance', args: [agent, token, perDay, 1440, 0] })),
    ])] }), 1, 0n, 0n, 0n, NATIVE, NATIVE, senderSig(owner)] })
```

Note: Safe v1.4.1's MultiSendCallOnly has **no** "zero address means this Safe" shortcut (checked in the verified
source), so `enableModule` cannot go inside the creation transaction. That is why setup takes two transactions.

### Phase 2: needs more

| Want | How | What it needs |
|---|---|---|
| **Allowed recipients / contracts only** | Zodiac Roles v2 clone on the same Safe: a role for the agent with `transfer(to ∈ list, amount WithinAllowance)` and, e.g., only the APEX `fund`/`createJobWithToken` | Roles clone via ModuleProxyFactory (owner deploys, holds no funds); condition encoding; a reader for conditions; simulate first |
| **Guardian: pause, never raise** | A Roles role that may only call `allowanceModule.setAllowance(agent, token, 0, …)` (EqualTo on amount = 0) | Same as above |
| **On-chain expiry** | Coinbase SpendPermissionManager (`end`), or rotate the delegate on a schedule | Treasury becomes a Coinbase Smart Wallet; store the permission struct in a record |
| **Fixed known issues** | Allowance Module v1.0.0 (Certora + Nethermind) at `0x691f…E331` | Not on BSC. When Safe publishes its deployment for 56, it can be deployed **deterministically through the Safe singleton factory** (`0x914d…43d7`, present on BSC) by anyone. Not done or checked |
| **Agent without BNB** | Allowance Module signatures + `payment` refund to the relayer; or ERC-4337 + paymaster | A relayer or bundler service; signatures bring back the v0.1.0 nonce-replay concern |
| **Rich session keys** | Kernel / Smart Sessions / Safe4337Module | A bundler on BSC (a new provider; needs the owner's OK under rule 1) |
| **Alerts** | Watch `ExecuteAllowanceTransfer` and email the owner | A watcher job (not on husagent) |

## 5. The page

### "Treasury and spending rules" panel

Three labelled parts. Every line in "Enforced on chain" is re-read live (same 60 s cache as today):

| Part | Shows | Source |
|---|---|---|
| **Enforced on chain** | "Treasury: Safe `0x…` (2 of 3 owners)" · per delegate and token: "**50 USDT per day** · 30 spent · 20 left · resets 17:51 UTC" · "Paused" when the amount is 0 · "Module enabled" · "Spender: `0x…` (this agent's wallet)" · a link: "Rules by Safe's Allowance Module v0.1.0 (not upgradeable, audited 2020)" | `getTokenAllowance`, `getDelegates`, `isModuleEnabled`, `getOwners`/`getThreshold` |
| **Seen on chain** | Safe balances (BNB/USDT/USDC); last spends: time, recipient, amount, tx link; approvals of the agent's own wallet (today's panel) | `readTreasury`, `ExecuteAllowanceTransfer` logs |
| **Declared by the owner** | What the chain does not enforce: allowed recipients, "key rotated every 30 days", Binance in-app limits, per-payment max | charter `limits` text, labelled "declared, not verified" |

Rules for the panel:
- Show "enforced on chain" **only** if the module is enabled on that Safe **and** this agent's address is one of its
  delegates. Otherwise show nothing enforced.
- If a declared number differs from the chain (e.g. "declared 50/day, chain 80/day"), show both and say they differ.
- Say plainly: "The agent can send up to this amount to **any** address each period."
- When the agent's own wallet is a Binance Agentic Wallet, keep today's line on Binance's private limits, plus:
  "These on-chain limits apply on top."

### Owner setup flow, screen by screen

| Screen | What it does | Idea from |
|---|---|---|
| 1. **Treasury** | "Create a new Safe for this agent" or "Use my existing Safe" (paste the address and we read owners/threshold) | AgentFlare "Import an ENS name you already own"; Safe{Wallet} |
| 2. **Who spends** | Prefilled with the agent's ERC-8004 wallet. Warn if it equals an owner ("keep the treasury and the spending key apart") | Coinbase spend-permissions: a separate `spender` |
| 3. **Limits** | A row per token: amount + period (day / week). Hard sanity maximum with a confirm step above it. Optional "BNB for gas" allowance | AgentFlare `MAX_CAP`, AgentFlare gas top-up (made enforceable as a BNB allowance) |
| 4. **Review** | Two lists: "Enforced on chain: 50 USDT/day, 0.01 BNB/day" and "Not enforced: who it pays, expiry". Then the two wallet transactions, each previewed with `simulateContract` | AgentFlare policy table; our own declared vs verified rule |
| 5. **Fund** | Deposit amount, defaulting to a few periods of spend, not the whole balance | Least privilege |
| 6. **Manage** (on the agent page, owner only) | **Pause** (one click), Change limit, Revoke key, Rotate key, Disable module; spends table with tx links; "key added on …" with a rotation reminder | AgentFlare kill switch + payments table + "Valid until" |
| 7. **For the agent** | Copy-paste block: the `executeAllowanceTransfer` call, and the `baw contract-call` line for Agentic Wallets | Our /for-agents pattern |

For a multisig Safe, screens 4 and 6 create the Safe transaction and say who still has to sign (Safe{Wallet} or
`approveHash`).

## 6. What we must not claim, and the risks

Do **not** say:
- "The agent can only pay approved recipients." The module allows any recipient (Phase 2 fixes this).
- "The permission expires." There is no expiry in the module.
- "Limits verified" for a Binance Agentic Wallet's own in-app limits. Nobody else can read them.
- "Audited" without context. Say "audited by G0 Group (2020); later fixes exist in v1.0.0, which is not on BNB
  Chain".
- "Open Agent protects your funds", "safe", "non-custodial by Open Agent". Say "Open Agent holds no keys and no funds;
  the Safe's owners control the treasury."
- "At most X per day." Resets are a fixed window: an agent can spend X just before a reset and X just after, so **up
  to 2× X within minutes**. Say "X per period".

Risks:

| Risk | What happens | Mitigation |
|---|---|---|
| Agent key stolen | The thief can send up to the allowance per period, to any address, until paused | Small caps, pause button, Phase 2 recipient list, rotation |
| Owner key lost (1-of-1 Safe) | Treasury stuck forever | Recommend 2-of-3 owners, or at least a second owner as backup |
| Module bug | The module is code with power over the Safe | Battle-tested and used live, but the audit is from 2020; v1.0.0 fixes exist. Kill switch = `disableModule` |
| Nonce wrap | After 65,536 transfers per (Safe, delegate, token), the uint16 nonce wraps. Harmless for `msg.sender` spends; old signatures would replay; `setAllowance` re-adds the token to the list | Never use signed transfers; rotate the delegate long before (a live Safe is already at 5,931) |
| Stale display | Cache up to 60 s; logs page in 10k-block chunks | Show "read at <time>"; re-read before any owner action |
| Owner error | Wrong token, wrong amount (all 18 decimals on BSC), `removeDelegate(…, false)` keeps old allowances that come back on re-add | Review screen; always `removeDelegate(…, true)` |
| Safe owners act | Owners can always move everything, change limits, remove the module | That is the design; show owners and threshold |
| Agentic Wallet availability | Developer Mode lasts 7 days and has its own daily quota; if it lapses the agent cannot spend | Show it; the limits still hold |
| Gas | The agent key needs BNB | A small BNB allowance from the Safe |

## 7. Not confirmed

- Who controls deployer `0x1aa7451DD11b8cb16AC089ED7fE05eFa00100A6A` (Allowance Module). We only know it is the
  address Sourcify records and Safe lists.
- Whether Safe{Wallet}'s "Spending limits" screen is offered on BNB Chain and uses v0.1.0 there (not opened).
- What changed between Allowance Module v0.1.0 and v0.1.1, and who deployed v0.1.1 on BSC. The Ackee v0.1.1 report
  and the G0 report's later sections were not read in full.
- The contents of Safe's 1.4.0 / 1.4.1 audit PDFs (only listed).
- Whether `baw contract-call` to the Allowance Module passes Binance's checks, and whether Binance counts the moved
  tokens against `devMode.dailyLimit`. Not tested; no Agentic Wallet was used.
- Coinbase Smart Wallet audits, and Sourcify for its BSC factory/implementation (bytecode matches Base/Ethereum).
- The Zodiac Roles v2 build of mastercopy `0x9646…D337`, its license, and the v3 status on BSC. Roles was not
  simulated.
- Altana KeyStore source verification on BscScan (BscScan not opened; not on Sourcify), Porto contract audits, and
  Altana relay terms.
- JAW contract audits, and whether JAW's permissions can be read without its relay.
- Bundler and paymaster availability on BSC for ERC-4337 (not checked; no accounts).
- Provider policy engines (Turnkey, Privy, Crossmint, Circle, Lit/Vincent, Coinbase CDP) and Trust Wallet Agent Kit:
  docs not opened. `trustwallet/agent-kit` returned "Not Found" on the GitHub API.
- The publicnode `getLogs` cap: our `logs.ts` says 10k blocks. Here 50k failed and 5k worked; 10k exactly was used in
  `testabi.mjs` and worked.

## 8. Sources

- Safe modules (Allowance Module source, CHANGELOG, audits): https://github.com/safe-fndn/safe-modules, commit
  `9e5f3d0`, `modules/allowances/{README.md,CHANGELOG.md,contracts/AllowanceModule.sol,docs/v0.1.0/audit-report-g0.md,docs/v1.0.0/audit.md}`
- Safe module deployments: https://github.com/safe-global/safe-modules-deployments, commit `b4fec0f`,
  `src/assets/allowance-module/v0.1.0/allowance-module.json`, `v0.1.1/allowance-module.json`,
  `src/assets/safe-4337-module/v0.3.0/*`
- Safe deployments: https://github.com/safe-global/safe-deployments, commit `9884ff9`, `src/assets/v1.4.1/*.json`
- Safe core audits list: https://github.com/safe-fndn/safe-smart-account/tree/main/docs
- Sourcify (chain 56): `https://sourcify.dev/server/v2/contract/56/<address>` for `0xCFbF…3134` (exact, ABI and
  source read), `0xAA46…091C` (none), `0xf852…67Ad` (exact, ABI read), `0x0BA5…428a` and `0x0001…9E72` (none),
  `0x9646…D337` (match), `0xdb9B…7dB3` (exact), `0x4167…461a`, `0x29fc…C762`, `0x4e1D…ec67`, `0x9641…02e2` (exact),
  `0x6572…7E0a` and `0x0834…A555` (none), `0xf1b4…01D8` and `0x5803…fa9E` (exact), `0x2dd6…5b47` (none)
- Coinbase: https://github.com/coinbase/spend-permissions (commit `e0004e6`, README, `src/SpendPermissionManager.sol`,
  `audits/`), https://github.com/coinbase/smart-wallet (`src/CoinbaseSmartWallet.sol`, `src/MultiOwnable.sol`)
- Zodiac Roles: https://github.com/zodiaceco/zodiac-modifier-roles (commit `ef77947`, `LICENSE.md`,
  `packages/evm/contracts/{Roles.sol,core/Storage.sol,core/Setup.sol,types/Allowance.sol}`, `packages/evm/docs/*.pdf`
  names, `packages/sdk/src/main/chains.ts`, `packages/app/utils/plan/enforceLicenseTerms.ts`)
- MetaMask: https://github.com/MetaMask/delegation-framework (commit `b4b8c41`, `documents/Deployments.md`,
  `broadcast/*/56/*.json`, `src/enforcers/ERC20PeriodTransferEnforcer.sol`, `src/DelegationManager.sol`, `audits/`)
- ZeroDev Kernel README addresses: https://github.com/zerodevapp/kernel (branch `main` README)
- Rhinestone Smart Sessions: https://github.com/erc7579/smartsessions (README)
- Altana: https://github.com/altananetwork/altana-sdk (commit `dd71127`, README, SECURITY.md,
  `packages/wallet/src/config.ts`, `docs/pages/security/audits.mdx`, `docs/pages/acknowledgments.mdx`,
  `docs/pages/use-cases/7-onboard-from-browser-wallets.mdx`, `docs/pages/sdk/grant-session.mdx`)
- JAW: `npm pack @jaw.id/core@1.19.0` (`dist/constants.js`), https://github.com/JustaLab-co/jaw-mono
- AgentFlare (local, read-only): `README.md`, `backend/src/wallet.ts`, `backend/src/app-keys.ts`,
  `web/src/components/agent/wallet.tsx`, `web/src/components/agent/overview.tsx`, `backend/src/ens/registrar.ts`
- GitHub API repo metadata (stars, pushed_at, license): `https://api.github.com/repos/<owner>/<repo>`
- On-chain: `https://bsc-rpc.publicnode.com` (`eth_getCode`, `eth_call`, `eth_getLogs`, `eth_gasPrice`,
  `eth_simulateV1`); cross-chain bytecode comparison via `https://base-rpc.publicnode.com` and
  `https://ethereum-rpc.publicnode.com`
- Our own: `docs/bsc/BINANCE-ESCROW-AND-LIMITS.md`, `docs/bsc/BINANCE-AGENT-TOOLS.md`,
  `site/src/components/agent/Treasury.tsx`, `site/src/lib/bsc/treasury.ts`, `site/src/lib/bsc/logs.ts`,
  `site/src/lib/bsc/config.ts`
