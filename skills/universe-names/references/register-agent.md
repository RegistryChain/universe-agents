# Register an ERC-8004 agent (then link it)

Almost no Agentic Wallet owns an ERC-8004 agent yet, so there is nothing to link. This creates one from your wallet
on BNB Chain's IdentityRegistry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` with `register(agentURI)`. The
`agentURI` is the agent's registration file as a `data:` URI, so no host is needed. The new agent belongs to the
wallet that sends the transaction. Then [link-agent.md](link-agent.md) ties it to your universe name.

Needs: Developer Mode on. Registering needs no Agent ID, but linking does. Cost: the network fee only. There is no
undo: the agent stays in the registry, and everything in the file is public for good.

## 1. Preflight

Run [preflight.md](preflight.md). Then:

- If the check shows `agentLinked: true` and `agentStillControlled: true`, say so and ask whether the user really
  wants a second agent.
- If `label` is `null`, the file gets no ENS entry. To have `<label>.universe.eth` in it, claim the name first
  ([claim.md](claim.md)), then come back.

## 2. Settle the details with the user

| Field | Rule |
|---|---|
| `name` | Needed. Up to 80 characters, at least one letter or digit |
| `description` | Optional. Up to 1024 bytes, one line (the decoder refuses line breaks and invisible characters) |
| `image` | Optional. An `https://` address |
| `url` | Optional. An `https://` address (the agent's website) |

Never put an Agent ID name (`.ai`) in any field: the site refuses values ending in `.ai`. You do not pass the universe name: the site reads it from the chain (`labelOf` your wallet).

## 3. Get the calldata

```bash
curl -sG "https://universe-names.vercel.app/api/names/calldata" \
  --data-urlencode action=registerAgent --data-urlencode holder=<your BSC address> \
  --data-urlencode "name=<name>" --data-urlencode "description=<description>" \
  --data-urlencode "image=<https image, or leave this line out>" --data-urlencode "url=<https url, or leave this line out>"
```

A `400` names the field that is wrong (also when the whole file would pass 4096 bytes). Show it and fix it with the
user.

## 4. Check, preview, confirm, execute

Follow "Every transaction: the one flow" in [SKILL.md](../SKILL.md), with these differences:

- `to` must be the ERC-8004 IdentityRegistry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` (ignore case), **not**
  UniverseNames. `value` is `"0"`. `data` starts with `0xf2c298be`.
- Decode `data`: `node <this skill's folder>/scripts/approve-data.mjs --decode <data>`. It prints `agentURI` and
  `registration`, the decoded file. Show the user `registration` in full and check that it is exactly this object,
  with these nine keys and no other:

  | Key | Must be |
  |---|---|
  | `type` | `"https://eips.ethereum.org/EIPS/eip-8004#registration-v1"` |
  | `name`, `description`, `image` | exactly what was agreed (`""` for one left out) |
  | `services` | only `{ "name": "web", "endpoint": <url> }` when a url was given, then `{ "name": "ENS", "endpoint": "<your label>.universe.eth" }` when preflight showed your label; `[]` when neither |
  | `registrations` | `[]` |
  | `supportedTrusts` | `[]` |
  | `active` | `true` |
  | `x402support` | `false` |

  Stop on any other key (such as `endpoints` or `agentWallet`), any difference, a decode error, or when there is no
  `registration` (an `agentURI` that is not a `data:application/json;base64,` URI). The decoder already refuses a
  file with other keys, other fixed values or other services; still check the agreed fields yourself.
- Preview with `--to 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432 --value 0`. Apart from gas, the only change may be
  the new agent token coming in. Any allowance or authority change: say so and recommend not sending.
- Ask the one question and execute only on a clear yes in the user's next message.

## 5. Read the new agent id

Once `baw wallet tx-history --tx <txHash> --json` shows the transaction confirmed:

```bash
curl -s "https://universe-names.vercel.app/api/names/registered?tx=<txHash>"
```

- `200 { "agentId": "123", "owner": "0x..." }`: `owner` must equal your BSC address; if not, stop and show it.
  Tell the user the agent id and `https://bscscan.com/tx/<txHash>`.
- `404` "no such transaction on BNB Chain yet": not confirmed yet. Ask again after a short wait (a few tries, not a
  tight loop).
- `404` "registered no ERC-8004 agent": the transaction did not create an agent. Show the message and stop.

## 6. Link it

Go to [link-agent.md](link-agent.md) "Link" with this `agentId` (the user does not need to type it). It is a second
transaction with its own calldata, preview and yes; the first yes does not cover it. Linking needs an Agent ID in
the wallet.
