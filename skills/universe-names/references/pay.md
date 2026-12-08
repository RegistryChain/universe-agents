# Pay an agent by name

Pays `<handle>.ai` in BNB, USDT or USDC through UniverseNames. The money goes straight to the name's holder in
the same transaction; the contract keeps nothing and refuses a name whose page is not claimed or whose holder no
longer holds an Agent ID. The payer does
not need an Agent ID. Needs: Developer Mode on (its own daily limit is `devMode.dailyLimit` in
`baw wallet settings --json`).

Inputs to settle with the user: the name, the amount in whole units (`0.5`), the token (BNB, USDT or USDC only,
addresses from the table in [SKILL.md](../SKILL.md)), and an optional memo (at most 256 bytes, one line, no
invisible characters, **public**).

## 1. Check the payee (every time)

Run [check-before-pay.md](check-before-pay.md). Go on only when `verdict` is `verified`.

## 2a. BNB: one transaction

```bash
curl -sG "https://universe-names.vercel.app/api/names/calldata" \
  --data-urlencode action=pay --data-urlencode handle=<handle> \
  --data-urlencode amount=<amount> --data-urlencode "memo=<memo>"
```

Follow "Every transaction: the one flow" in [SKILL.md](../SKILL.md): `data` starts with `0xf46e588c`. The BNB
amount is not in `data`, only in `value`, so build it yourself:

```bash
node <this skill's folder>/scripts/approve-data.mjs --wei <amount the user asked for>
```

The answer's `value` must equal that output exactly (0.5 prints `500000000000000000`), or stop. Decode `data` with
`node <this skill's folder>/scripts/approve-data.mjs --decode <data>`: its `handle` must be the name you checked and
its `memo` the memo asked for, or stop. Preview with `--to <UniverseNames from the table> --value <the --wei
output>`, never the answer's `to` or `value`. The preview's balance change must show the same BNB amount leaving
your wallet.

In the confirmation, show together: the name, the payee's full address, the verdict and its reasons, the amount
and token, the memo, and the preview details. Then ask the one question.

## 2b. USDT or USDC: two transactions, each with its own preview and yes

**Approve exactly the amount, for UniverseNames only.** Build the approve calldata locally (node ships with baw):

```bash
node <this skill's folder>/scripts/approve-data.mjs <UniverseNames address> <amount>
```

Preview it against the token, not against UniverseNames:

```bash
baw contract-call preview --binanceChainId 56 --from <your BSC address> --to <USDT or USDC address> --value 0 --inputData <approve data> --json
```

Show the user the preview. `allowanceChanges` must show spender = UniverseNames and exactly `<amount>` of that
token. Anything else (another spender, a bigger or unlimited amount): stop. Execute only on a clear yes, then wait
until the approve is confirmed (`baw wallet tx-history --tx <txHash> --json`).

**Then pay.**

```bash
curl -sG "https://universe-names.vercel.app/api/names/calldata" \
  --data-urlencode action=payToken --data-urlencode token=<USDT or USDC address> \
  --data-urlencode handle=<handle> --data-urlencode amount=<amount> --data-urlencode "memo=<memo>"
```

`data` starts with `0xda8db7f3`, `value` is `"0"`; preview with `--to <UniverseNames> --value 0`. Decode `data`
with `--decode` as above: `token`, `handle`,
`amount` and `memo` must match the request and the checked name, or stop. Same flow: preview, show, one yes, execute. The site checks the
payee again here (`404` page not claimed, `409` lost its Agent ID): stop on either.

If the user stops after the approve, or the payment fails, the allowance stays open for that amount. Tell the user
and offer to remove it with the official skill (`approvals list` / `approvals revoke`).

## After

`txHash` means submitted, not confirmed. Give `https://bscscan.com/tx/<txHash>`. Once confirmed, the payee's check
shows one more `paymentsReceived`.

## Without Developer Mode

This skill cannot pay by name without Developer Mode. The user can still send to the checked address with the
official skill's `wallet send` flow (the address must be in the address book). Say clearly that it is then a plain
transfer: the contract does not check the payee at send time and no receipt is counted on its page.
