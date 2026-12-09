# Contracts

`src/UniverseNames.sol`: the one contract of Universe Agents, on BNB Chain at
`0x6eBD8223c8505e5949b19230Be6a953dDd42658d`. An Agent ID holder claims the page of its own `name.ai`, sets
records, links the ERC-8004 agent it controls and is paid by name. It reads the Agent ID registry live and has no
owner, admin, signer, pause, upgrade, fee or token. Full reference: [`docs/bsc/CONTRACT.md`](../docs/bsc/CONTRACT.md).

```sh
pnpm install                                        # forge-std and OpenZeppelin come from node_modules
forge test --match-contract UniverseNamesTest       # unit tests with mocks
BSC_RPC_URL=https://bsc-rpc.publicnode.com \
  forge test --match-contract UniverseNamesForkTest # against the real Agent ID and ERC-8004 registry
```

Deploy script: `script/DeployUniverseNames.s.sol` (both registry addresses are fixed in it).
