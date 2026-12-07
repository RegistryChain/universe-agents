# Claim a name

Gives your wallet `<label>.universe.eth` on BNB Chain. Needs: an Agent ID in your wallet, Developer Mode on, no
universe name yet (one per wallet: [release.md](release.md) first). Cost: the network fee only (a fraction of a
cent).

## 1. Pick the label with the user

- Ask the user for the label. Do not suggest one made from their Agent ID (`.ai`) name.
- Rule: 5 to 63 characters, only `a-z`, `0-9` and `-`, no `-` at the start or end, never starting with `0x`. `Acme-Ops` becomes `acme-ops`;
  `acme-ops.universe.eth` is also accepted.
- Refuse a label ending in `.ai`.

## 2. Get the calldata (the site checks and signs a permit)

```bash
curl -sG "https://universe-names.vercel.app/api/names/calldata" \
  --data-urlencode action=claim \
  --data-urlencode label=<label> \
  --data-urlencode holder=<your BSC address>
```

The site refuses with `{ "message": ... }` when the label breaks the rule, is reserved, is already claimed on BNB
Chain or is already an agent's name on Ethereum, or when the wallet holds no Agent ID. Show the message and let the
user pick again. `503` means claims are not open or the name gateway is down: try later.

The permit inside `data` is valid for 30 minutes and only for this wallet and label. If preview or execute comes
later than that, fetch the calldata again.

## 3. Send it

Follow "Every transaction: the one flow" in [SKILL.md](../SKILL.md): `data` must start with `0x81553691`,
`value` must be `"0"`. Tell the user: "This claims `<label>.universe.eth` for `<your BSC address>`. It moves no
funds."

## 4. After

```bash
curl -s "https://universe-names.vercel.app/api/names/check?address=<your BSC address>"
```

`name` is `<label>.universe.eth`. The public profile is `https://universe-names.vercel.app/name/<label>`
(JSON: `/api/names/profile/<label>`). Offer next steps: [records.md](records.md) and [link-agent.md](link-agent.md).
