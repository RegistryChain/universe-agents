# OpenAgenting on BNB Chain

`OpenAgenting` holds the pages of Agent ID names on BNB Chain. A wallet's name is its own Agent ID handle
(`<handle>.ai`), read live from the Agent ID registry. The contract stores nothing about the name itself: only
whether a wallet claimed its page, its text records and its link to an ERC-8004 agent. It also routes payments by
name, straight from payer to payee.

One naming note: the deployed contract's verified source on BscScan carries its original contract name,
`UniverseNames` (file `contracts/src/UniverseNames.sol`). A deployed contract cannot be renamed, so the code keeps
that name and everything written for people calls it OpenAgenting.

| | |
|---|---|
| Address | `0x6eBD8223c8505e5949b19230Be6a953dDd42658d` (BNB Chain, chain id 56), deploy block `138228231` |
| Source | [`contracts/src/UniverseNames.sol`](../../contracts/src/UniverseNames.sol), Solidity 0.8.28, MIT |
| Imports | OpenZeppelin `SafeERC20`, `ReentrancyGuard` |
| Constructor | `constructor(address agentId, address identityRegistry)` |
| Agent ID registry (`AGENT_ID`) | `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F` |
| ERC-8004 IdentityRegistry (`IDENTITY`) | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |
| Tokens `payToken` takes | USDT `0x55d398326f99059fF775485246999027B3197955`, USDC `0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d` |

## Owner permissions: none

There is no owner, admin, signer, pause, upgrade (not a proxy), fee, token or withdraw. The two registry addresses
are immutable and set at deploy. Nobody, including us, can claim a page for another wallet, change a record, move a
link, block a payment or take funds. The contract never holds funds: payments are forwarded in the same call, and
a plain BNB send is sent back in the same call.

## What the contract reads

From the Agent ID registry, live on every call:

- `balanceOf(wallet)`: does the wallet hold an Agent ID.
- `handleOf(wallet)`: the wallet's handle without `.ai`, `""` if none.
- `ownerOfHandle(handle)`: the wallet that holds a handle, `address(0)` if none.

From the ERC-8004 IdentityRegistry: `ownerOf(agentId)` and `getAgentWallet(agentId)`.

A reverting registry call counts as "no": no handle, no owner, not controlled.

## Functions

### Writes

| Function | Who may call | What it does | Reverts with |
|---|---|---|---|
| `claim()` | A wallet with an Agent ID handle | Claims the caller's own page and counts a check-in. A second call does nothing | `NotAgentIdHolder(caller)` when the caller has no handle |
| `setText(string key, string value)` | A wallet that holds an Agent ID | Sets one public record of the caller (empty value clears it). Claims the page if it is not yet | `NotAgentIdHolder`, `EmptyKey` (key empty), `TooLong` (key over 64 bytes or value over 1,024 bytes) |
| `linkAgent(uint256 agentId)` | A wallet that holds an Agent ID and is the agent's `ownerOf` or `getAgentWallet` | Links the caller to the ERC-8004 agent, replacing any earlier link. Claims the page if it is not yet | `NotAgentIdHolder`, `NotAgentController(agentId)` |
| `unlinkAgent()` | Any wallet with a link | Removes the caller's link | `NoAgent` |
| `pay(string handle, string memo)` payable | Anyone | Sends the whole `msg.value` in BNB to the holder of `handle` | `NoSuchName(handle)` (unknown or unclaimed), `PayeeNotVerified(payee)` (no longer holds an Agent ID), `SelfPayment`, `ZeroAmount`, `TooLong` (memo over 256 bytes), `TransferFailed`; reentry is blocked |
| `payToken(address token, string handle, uint256 amount, string memo)` | Anyone, after an approve of `amount` for this contract | Moves `amount` of USDT or USDC straight from caller to the holder of `handle` | `UnsupportedToken(token)`, then the same as `pay`; the token's own error when the approve is missing |
| `receive()` (plain BNB send) | Anyone | Marks the sender as checked in, claims the page of a sender with a handle, and sends the whole amount back | `TransferFailed` when the sender cannot take BNB back |

`handle` is the Agent ID handle, lowercase, without `.ai`.

### Reads

| Function | Answer |
|---|---|
| `resolve(string handle)` | `(holder, verified, agentId, agentLinked)` for a claimed page; all zero for any other handle. `verified` is true while the holder still holds an Agent ID. The agent link is reported only while the holder still controls that agent (read live) |
| `check(address wallet)` | The trust check facts: `holder` (holds an Agent ID now), `handle` (read live, and empty until the wallet claimed its page), `claimed`, `agentLinked`, `agentId`, `agentStillControlled` (read live from the IdentityRegistry), `checkedIn` |
| `isHolder(address)` | Holds an Agent ID now |
| `claimed(address)`, `checkedIn(address)`, `text(address, string)` | Public state |
| `names`, `checkIns`, `payments` | Counters: claimed pages, distinct wallets that checked in, `pay` and `payToken` calls |
| `AGENT_ID`, `IDENTITY`, `USDT`, `USDC` | The fixed addresses |

## Events

```solidity
event CheckedIn(address indexed wallet, bool holder);
event NameClaimed(address indexed holder, bytes32 indexed labelhash, string label);
event TextChanged(address indexed holder, string indexed indexedKey, string key, string value);
event AgentLinked(address indexed holder, uint256 indexed agentId);
event AgentUnlinked(address indexed holder, uint256 indexed agentId);
event Paid(address indexed from, address indexed to, bytes32 indexed labelhash, uint256 amount, string memo, bool fromHolder);
event PaidToken(address indexed from, address indexed to, bytes32 indexed labelhash, address token, uint256 amount, string memo, bool fromHolder);
```

`label` in `NameClaimed` is the handle; `labelhash` is `keccak256(handle)`. `fromHolder` says whether the payer held
an Agent ID. The site counts receipts for the trust check from `Paid` and `PaidToken`.

## Design choices

- **An unclaimed handle reverts like an unknown one.** `resolve` returns all zero and `pay` reverts with
  `NoSuchName` for both. The hackathon rules say Agent ID "must not be packaged as a tool for looking up other
  people's wallets by name". If the error told the two cases apart, or named the wallet, the contract would be that
  tool. Only a holder that opted in by claiming its page can be found or paid by name.
- **Claim by plain send exists** because a contract call needs Developer Mode in the Agentic Wallet, and a plain
  send does not. Any amount of BNB sent to the contract claims the sender's page and comes straight back. The
  holder still sends it from its own wallet, so nobody can claim for someone else.
- **A wallet that did not claim is not tied to its name in either direction.** `check(wallet)` returns the handle
  only for a claimed wallet, and the contract has no public wallet-to-handle read of its own. The Agent ID registry
  stays the place for that.
- **`resolve` reports an agent link only while it is true.** A holder that gave its agent away keeps the stored
  link, but `resolve` and `check` both read the IdentityRegistry live and stop reporting it.
- **`setText` and `linkAgent` also claim.** A holder that fills in its page has opted in; a separate `claim()`
  first would only cost one more transaction.
- **Only USDT and USDC.** Receipts feed the trust check. With any token allowed, a wallet could pay itself or a
  friend in a worthless token and log receipts for the cost of gas. For the same reason paying yourself is refused.
- **A payee must still hold an Agent ID.** `pay` checks `balanceOf` at payment time, so a page whose wallet lost
  its Agent ID cannot be paid.
- **No storage of names.** The handle is read live from the Agent ID registry, where it is permanent and cannot be
  transferred. Nothing here can go out of sync with it.

## Gas

Measured on 2026-12-08 with `forge test --gas-report`: local tests with mocks (33 tests) and a BNB Chain fork against
the real Agent ID registry and IdentityRegistry (2 tests). The minimum includes calls that revert or do nothing.
BNB cost = (gas + 21,000 base) x 0.05 gwei, the gas price forge estimated on BNB Chain that day. Calldata adds a
little.

| Function | Gas, local: min / median / max | Gas, fork | BNB at max |
|---|---:|---:|---:|
| deploy | about 1,478,000 (forge's limit 1,921,123 is its estimate x 1.3) | | about 0.000074 (0.000096 at the limit) |
| `claim()` | 25,770 / 122,086 / 122,086 | 120,058 first claim | 0.0000072 |
| `setText`, short value / 1,024-byte value | 30,148 / 46,774 / 796,646 | | 0.0000034 / 0.0000409 |
| `linkAgent` | 29,164 / 179,186 / 182,302 | 132,014 | 0.0000102 |
| `unlinkAgent` | 23,550 / 28,378 / 33,207 | | 0.0000027 |
| `pay` | 33,714 / 41,358 / 118,377 | 78,044 | 0.0000070 |
| `payToken` (the approve is a separate transaction) | 28,447 / 42,001 / 110,246 | | 0.0000066 |
| plain send (claim or check-in, refunded) | 34,594 / 88,151 / 133,315 | | 0.0000077 |
| `resolve`, `check` and other reads | 8,608 to 32,611 | | free (`eth_call`) |

Deploy gas comes from a dry run of the deploy script against BNB Chain (`forge script` without `--broadcast`).

## Deploy

From `contracts/`, with Foundry on `PATH` (`export PATH=$HOME/.foundry/bin:$PATH`):

```sh
forge script script/DeployUniverseNames.s.sol:DeployUniverseNames \
  --rpc-url https://bsc-rpc.publicnode.com \
  --private-key "$DEPLOYER_KEY" \
  --broadcast
```

Drop `--broadcast` and the key to simulate. The script refuses any chain but 56, checks that both registries have
code, and logs the new address. Both registry addresses are fixed in the script, so a stray environment variable
cannot point a deploy at another contract.
The deployer must hold at least the gas limit up front: about 0.0001 BNB at 0.05 gwei.

After the deploy:

1. Verify the source (next section).
2. In the site's environment, set `NEXT_PUBLIC_UNIVERSE_NAMES_ADDRESS` to the address and
   `NEXT_PUBLIC_UNIVERSE_NAMES_FROM_BLOCK` to `138228231`, then build the site again (`NEXT_PUBLIC_` values are
   fixed at build time). Without the block, log scans read only about the last day, and receipt counts shrink.
3. Check `GET /api/names/stats` answers with the address as `contract`.

## Verify

```sh
ADDR=0x6eBD8223c8505e5949b19230Be6a953dDd42658d
ARGS=$(cast abi-encode "constructor(address,address)" \
  0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F \
  0x8004A169FB4a3325136EB29fA0ceB6D2e539a432)
```

BscScan, through the Etherscan v2 API:

```sh
forge verify-contract --chain 56 "$ADDR" src/UniverseNames.sol:UniverseNames \
  --constructor-args "$ARGS" --etherscan-api-key "$ETHERSCAN_API_KEY" --watch
```

Sourcify (no key):

```sh
forge verify-contract --chain 56 "$ADDR" src/UniverseNames.sol:UniverseNames --verifier sourcify
```

BscScan web form (Solidity Standard-Json-Input, compiler v0.8.28, MIT): print the input with
`--show-standard-json-input > UniverseNames.standard-input.json` added to the first command, upload it, and paste
`${ARGS#0x}` as the constructor arguments.

## AgentWalletResolver: one read, name to agent wallet

`0x77aAc951EFc9d243c3e1e994bc59b27A1C239065` on BNB Chain, deployed 2026-12-09 at block 138265267, source
`contracts/src/AgentWalletResolver.sol`, verified on BscScan. It exists so another contract, or an agent that wants
one call instead of two, can turn an Agent ID name into the wallet to address.

| Function | Answers |
|---|---|
| `agentWalletOf(string handle) → address` | The wallet to address, or zero when the name has no claimed page |
| `resolve(string handle) → (address wallet, address holder, uint256 agentId, bool verified)` | The same, with the holder, the linked agent and whether the holder still holds its Agent ID |
| `NAMES()`, `IDENTITY()` | The two contracts it reads, fixed at deploy |

The wallet it returns is the linked agent's own wallet, else the wallet that owns that agent, else the holder
itself. It resolves only names whose holder claimed its page, the same opt-in rule `OpenAgenting.resolve`
enforces, so a name is never turned into a wallet for someone who did not ask for it. A registry call that reverts
falls back to the holder rather than failing the lookup.

It holds no state, no funds and no owner, and nothing can write to it.

## Tests

```sh
forge test --match-contract UniverseNamesTest       # 33 unit tests with mocks
BSC_RPC_URL=https://bsc-rpc.publicnode.com \
  forge test --match-contract UniverseNamesForkTest # 2 tests on a BNB Chain fork
```

The fork tests use a real Agent ID holder found in a `Registered` event of the Agent ID registry: before it claims,
`resolve` hides it; after `claim()` it resolves and can be paid by name; a wallet without an Agent ID is refused.
They also link the real ERC-8004 agent 422679 from its real owner. That owner holds no Agent ID, so only its Agent ID
balance is mocked; the registry reads are real.
