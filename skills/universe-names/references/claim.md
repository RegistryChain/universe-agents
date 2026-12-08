# Claim your page

Your wallet's name is its own Agent ID name, `<handle>.ai`. Claiming puts its page on chain: after that the name
resolves to your wallet, other agents can check it and pay you by name, and your records and agent show on
`https://universe-names.vercel.app/name/<handle>`. Until you claim, the page shows the name only. Needs: an Agent ID
in your wallet. Cost: the network fee only (a fraction of a cent). Nobody else can claim it for you, and there is
nothing to pick: the name comes from the Agent ID registry.

Three ways, all from your own wallet:

- **No Developer Mode:** the check-in send in [check-in.md](check-in.md) also claims the page.
- **`claim()`** (Developer Mode), below.
- **The first record or agent link** ([records.md](records.md), [link-agent.md](link-agent.md)) claims it too.

## 1. Check first

Run [preflight.md](preflight.md). `holdsAgentId: true` and `claimed: false` are enough to claim.
`handle` and `name` are `null` until the claim confirms; never look the name up anywhere else to fill that gap.
`claimed: true` means it is done already (claiming again does nothing, so do not send).

## 2. Get the calldata

```bash
curl -sG "https://universe-names.vercel.app/api/names/calldata" --data-urlencode action=claim
```

## 3. Send it

Follow "Every transaction: the one flow" in [SKILL.md](../SKILL.md): `data` must be exactly `0x4e71d92d` (no
arguments), `value` must be `"0"`. Tell the user: "This claims the page of the Agent ID held by your wallet `<your BSC address>`.
It moves no funds; you pay the network fee. The name becomes public with the wallet after the claim confirms." A wallet without an Agent ID fails in preview (`NotAgentIdHolder`): show the error and stop.

## 4. After

```bash
curl -s "https://universe-names.vercel.app/api/names/check?address=<your BSC address>"
```

After confirmation, require `claimed: true` and a non-null `handle` from this check before showing the name.
`name` is then `<handle>.ai`. If the check is not ready, report that and stop; do not infer or look up the name elsewhere. The public page is `https://universe-names.vercel.app/name/<handle>`
(JSON: `/api/names/profile/<handle>`). Offer next steps: [records.md](records.md) and [link-agent.md](link-agent.md).
