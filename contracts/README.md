# contracts

`EntityResolver.sol`: ENSIP-10 + EIP-3668 offchain resolver for `universe.eth` on ENSv2.
Built from the ENS reference `OffchainResolver` / `SignatureVerifier`
(ensdomains/offchain-resolver, commit `099b7e9`).

| Item | Value |
|---|---|
| Constructor | `(address owner, string[] urls, address[] signers)` |
| `resolve(bytes name, bytes data)` | reverts `OffchainLookup(address(this), urls, resolve(name,data) calldata, 0xf4d4d2f8, abi.encode(callData, address(this)))` |
| Legacy getters | `addr(bytes32)`, `addr(bytes32,uint256)`, `text(bytes32,string)`, `contenthash(bytes32)`: same lookup with their own `msg.data` as callData |
| Callback | `resolveWithProof(bytes response, bytes extraData)`, selector `0xf4d4d2f8` |
| Response | `abi.encode(bytes result, uint64 expires, bytes sig)` |
| Digest | `keccak256(abi.encodePacked(hex"1900", address(this), uint64 expires, keccak256(request), keccak256(result)))` |
| Signature | `ECDSA.recover` over the raw digest: no EIP-191 wrap, no chain id (differs from V1, see `src/SignatureVerifier.sol`) |
| Admin (owner only) | `setUrls(string[])` -> `UrlsChanged`, `setSigner(address,bool)` -> `SignerChanged` |
| ERC-165 | `0x01ffc9a7`, `0x9061b923`, `0x3b3b57de`, `0xf1cb7e06`, `0x59d1d43c`, `0xbc1c58d1` |

```sh
pnpm build   # forge build
pnpm test    # forge test
```

The `.sol` sources are left exactly as deployed and verified on Sourcify (`exact_match`), comments included, so the
verified source stays reproducible from this repo.

`../test/vectors/sign.json` is the shared signing vector: the gateway's TypeScript signer produces
it and `test_sharedVector_gatewaySignatureVerifies` checks the contract accepts it byte for byte.

## UniverseRegistrar

`UniverseRegistrar.sol`: rents `<slug>.universe.eth` on the `universe.eth` ENSv2 subregistry to the owner of the
matching ERC-8004 agent, for USDC sent straight to the RC Safe. Spec and deploy steps: `../docs/registrar.md`.
Tests run against the real `PermissionedRegistry`, vendored from ensdomains/contracts-v2@48b3e2d under
`vendor/ens-contracts-v2/` (tests only).

## UniverseNames

`UniverseNames.sol` (BNB Chain): name pages for Agentic Wallets. A wallet's name is its own Agent ID handle
(`<handle>.ai`), read live from the Agent ID registry (`0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F`); nothing about
a name is stored. Owner permissions: none. No owner, admin, signer, pause, upgrade, fee or token. It never keeps funds.

| Item | Value |
|---|---|
| Constructor | `(address agentId, address identityRegistry)` |
| Claim | `claim()`, or the holder's first `setText` / `linkAgent`, or a plain BNB send (refunded) -> `NameClaimed(holder, keccak256(handle), handle)` once |
| Pay | `pay(handle, memo)`, `payToken(USDT or USDC, handle, amount, memo)`: payee = `ownerOfHandle(handle)`, must have claimed and still hold an Agent ID |
| Views | `handleOf(wallet)`, `resolve(handle)` (only claimed wallets resolve), `check(wallet)`, `isHolder(wallet)`, `claimed(wallet)` |

Fork tests: `BSC_RPC_URL=https://bsc-rpc.publicnode.com forge test --match-contract UniverseNamesForkTest`.
