# UniverseNames on BNB Chain

`contracts/src/UniverseNames.sol`, Solidity 0.8.28 (optimizer 200 runs, EVM `cancun`), OpenZeppelin 5.6.1
(`EIP712`, `ECDSA`, `SafeERC20`, `ReentrancyGuard`). Spec: [SPEC.md](SPEC.md).

| | |
|---|---|
| Chain | BNB Chain, chain id 56 |
| Address | not deployed yet (the deploy script logs it) |
| Constructor | `(address agentId, address identityRegistry, address signer)` |
| Agent ID | `0x60b9262456de011f7d15a54cdd8c48baaa8b022f` (only `balanceOf` is called) |
| ERC-8004 IdentityRegistry | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` (only `ownerOf` and `getAgentWallet` are called) |
| SIGNER | `0x7794fC06425E4801035104F8F690c48697884fA2` |

## What the contract enforces

- **Only Agentic Wallets get names.** `claim`, `setText` and `linkAgent` revert with `NotAgentIdHolder` unless the
  caller holds an Agent ID right now (`balanceOf(caller) > 0`). Agent ID names (`*.ai`) are never read or stored:
  the label is a separate name the holder picks.
- **Label rule.** 5 to 63 bytes, only `a-z`, `0-9` and `-`, no leading or trailing `-` (the rule of
  `UniverseRegistrar` on Ethereum), and no `0x` at the start, so no label looks like a wallet address.
- **One name per wallet, one wallet per name.** A taken label cannot be claimed again until its holder calls
  `release`. Nobody else can move, change or delete a name.
- **A claim needs a fresh permit from SIGNER** for that exact wallet, label and deadline (EIP-712
  `Claim(address holder,string label,uint256 deadline)`, domain `"UniverseNames"`, `"1"`, chain id, contract). A
  permit for one wallet is useless to any other wallet.
- **Agent link is checked on chain.** `linkAgent(id)` succeeds only when the caller is the agent's `ownerOf` or
  `getAgentWallet` on the ERC-8004 registry. `check` re-reads both live, so `agentStillControlled` turns false the
  moment the agent moves.
- **Payments go straight to the payee.** `pay` forwards the whole `msg.value`; `payToken` moves exactly `amount`
  from payer to payee with `safeTransferFrom` (the payer approves exactly that amount first). Both refuse a payee
  that no longer holds an Agent ID (`PayeeNotVerified`); `resolve` reports such a name as `verified = false`. Both
  are `nonReentrant`.
- **Receipts cannot be faked for free.** Both refuse paying your own name (`SelfPayment`), and `payToken` takes only
  USDT and USDC on BNB Chain (`UnsupportedToken` for any other token), so a worthless token cannot log a `PaidToken`
  receipt. Paying from a second wallet still costs real money; the trust check counts distinct payers and distinct
  Agent ID holder payers for that reason.
- **Check-in keeps nothing.** A plain send from any wallet marks it `checkedIn` (counted once per wallet) and sends
  the whole amount back in the same call.
- **The contract never holds funds** and has no withdraw function.

## Owner permissions: none

No owner, no admin, no pause, no upgrade (not a proxy), no fees, no token, no withdraw.

The only privileged key is **SIGNER** (immutable, set in the constructor). Its exact scope:

- It can approve a **new** claim: a valid `claim` needs SIGNER's signature over (holder, label, deadline). Our site
  signs only after its checks (label rule, `.ai` refused, reserved names, label free on chain and on Ethereum, the
  holder holds an Agent ID). This is the anti-squatting gate.
- It **cannot** claim for anyone: only the holder named in the permit can send that claim, and only while it holds
  an Agent ID.
- It **cannot** take, change, release or block an existing name, edit records, link or unlink agents, move or
  freeze funds, or stop payments and check-ins. If the key were lost, existing names, records, links, payments and
  check-ins keep working; only new claims stop.
- If the key leaked, the worst case is names approved that our site would have refused (still only for Agent ID
  holders, still one per wallet, still never taking a name someone holds).

## Functions and gas

Execution gas from `forge test --gas-report` (BNB Chain fork against the real Agent ID and registry for `claim`,
`linkAgent`, `pay`; local mocks for the rest). BNB per transaction = (gas + 21,000 base) x 0.05 gwei; calldata adds
a few thousand gas more.

| Function | Gas | BNB at 0.05 gwei |
|---|---:|---:|
| deploy | 2,145,974 (measured in the local rehearsal, docs/bsc/REHEARSAL.md) | 0.000107 |
| `claim(label, deadline, signature)` first interaction | 152,005 | 0.0000087 |
| `claim` after a check-in | 134,696 | 0.0000078 |
| `release()` | 40,190 | 0.0000031 |
| `setText(key, value)` short value (a URL) | 54,727 | 0.0000038 |
| `setText` with a 1,024-byte value | 789,969 | 0.0000405 |
| `linkAgent(agentId)` via owner / via agent wallet | 81,010 / 83,791 | 0.0000051 / 0.0000052 |
| `unlinkAgent()` | 23,528 to 33,185 | 0.0000022 to 0.0000027 |
| `pay(label, memo)` | 56,485 to 74,465 | 0.0000039 to 0.0000048 |
| `payToken(token, label, amount, memo)` payee's first token balance | 104,093 | 0.0000063 |
| check-in (plain send, refunded) first time / again | 79,378 / 37,005 | 0.0000050 / 0.0000029 |
| `resolve`, `check`, `isHolder`, `validLabel`, `permitDigest`, getters | 13,030 / 23,683 / view | free (`eth_call`) |

## Deploy

The deployer (`0x6b0947c7751367c8Fe8e79f665dC27839E0812c7`) spends about 0.00011 BNB but must hold at least 0.0002 BNB up front (forge sends a gas limit of 1.3x its estimate); send 0.001 BNB to be safe. From `contracts/`:

```sh
export PATH=$HOME/.foundry/bin:$PATH
forge script script/DeployUniverseNames.s.sol:DeployUniverseNames \
  --rpc-url https://bsc-rpc.publicnode.com \
  --private-key "$(cat ~/.secrets/universe-agents/deployer.key)" \
  --broadcast
```

Drop `--broadcast` (and the key) to simulate. The script refuses any chain but 56, checks that `AGENT_ID` and
`IDENTITY_REGISTRY` have code, and logs the deployed address. Defaults can be overridden with the env vars
`AGENT_ID`, `IDENTITY_REGISTRY` and `CLAIM_SIGNER`. Put the logged address in `NEXT_PUBLIC_UNIVERSE_NAMES_ADDRESS`.

## Deploy day checklist

In this order, right after the deploy transaction:

1. Verify the source (next section) and open `https://bscscan.com/address/<address>#code` to see it.
2. In Vercel (project `universe-names`, Production), set `NEXT_PUBLIC_UNIVERSE_NAMES_ADDRESS` to the address and
   `NEXT_PUBLIC_UNIVERSE_NAMES_FROM_BLOCK` to the deploy block (the block of the deploy transaction on BscScan).
   Without `FROM_BLOCK` the log scans read only about the last day, so "Agent ID holders seen" and every receipt
   count would quietly shrink by judging day.
3. Set `CLAIM_SIGNER_KEY` (the key of SIGNER `0x7794fC06425E4801035104F8F690c48697884fA2`) in the same place, server
   only. Without it `/api/names/permit` answers 503 and nobody can claim.
4. Redeploy the site: `NEXT_PUBLIC_` values are fixed at build time, so setting them changes nothing until a new
   build. Then check `GET /api/names/stats` returns the address as `contract`.
5. Replace the placeholders with the address: `NOT_DEPLOYED_YET` in `skills/universe-names/SKILL.md` ("Fixed
   values"), the "Not deployed yet" lines in `site/public/llms.txt`, the Contract row of `README.md` ("Live"), the
   Address row of this file, and "Contract address(es)" in `SUBMISSION.md` (address and BscScan link).
6. Claim the demo name `luna-trader` from an Agentic Wallet with the skill, set `description` and `url`, and link
   its ERC-8004 agent (or register one first), as in [DEMO.md](DEMO.md). Then open `/check?q=luna-trader` and
   `/name/luna-trader` and confirm the verdict is `verified`.
7. Check in from a second wallet with a plain send, so `/stats` shows activity from more than one wallet.

## Verify (three ways)

Set `ADDR` to the deployed address and build the constructor arguments once:

```sh
ADDR=0x...   # from the deploy log
ARGS=$(cast abi-encode "constructor(address,address,address)" \
  0x60b9262456de011f7d15a54cdd8c48baaa8b022f \
  0x8004A169FB4a3325136EB29fA0ceB6D2e539a432 \
  0x7794fC06425E4801035104F8F690c48697884fA2)
```

1. **BscScan through the Etherscan v2 API** (one Etherscan key covers every chain; if the key's plan refuses
   chain 56, use 2 or 3):

   ```sh
   forge verify-contract --chain 56 "$ADDR" src/UniverseNames.sol:UniverseNames \
     --constructor-args "$ARGS" --etherscan-api-key "$ETHERSCAN_API_KEY" --watch
   ```

2. **Sourcify** (no key; BscScan also shows Sourcify matches):

   ```sh
   forge verify-contract --chain 56 "$ADDR" src/UniverseNames.sol:UniverseNames --verifier sourcify
   ```

3. **BscScan web form** (bscscan.com/verifyContract, "Solidity (Standard-Json-Input)", compiler `v0.8.28`,
   license MIT). Print the standard JSON input and upload the file; paste `${ARGS#0x}` as the constructor
   arguments:

   ```sh
   forge verify-contract "$ADDR" src/UniverseNames.sol:UniverseNames --chain 56 \
     --show-standard-json-input > UniverseNames.standard-input.json
   ```

## Tests

```sh
forge test --match-contract UniverseNamesTest          # 37 unit tests with mocks
BSC_RPC_URL=https://bsc-rpc.publicnode.com \
  forge test --match-contract UniverseNamesForkTest    # 2 tests on a BNB Chain fork (skipped without the env var)
```

The fork test deploys against the real Agent ID and IdentityRegistry: a real Agent ID holder
(`0x6df827b48b50b4e3b0b31e96aa93fb8efffcb2c7`) claims a name and is paid by name, a wallet without one is refused,
and the real owner of ERC-8004 agent 422679 links it (only its Agent ID balance is mocked, because no wallet among
765 recent Agent ID holders owns an ERC-8004 agent; the registry reads are real).

## ABI note

The compiled ABI is the list in SPEC.md plus `eip712Domain()` and the `EIP712DomainChanged` event (ERC-5267, from
OpenZeppelin `EIP712`), `receive()` and the custom errors.
