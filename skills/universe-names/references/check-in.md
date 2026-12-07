# Check in with a plain send

The lowest-friction way to use universe.eth: send a tiny amount of BNB to UniverseNames and it sends the whole
amount back in the same transaction. Your wallet is marked `checkedIn` on chain. No Developer Mode, no Agent ID
required (holders are counted as holders). Cost: the network fee only, about 0.000005 BNB.

## 1. Address book (the user does this)

`wallet send` only sends to addresses in the wallet's address book, and the agent cannot add one. Show the user
the full UniverseNames address from [SKILL.md](../SKILL.md) and its BscScan page, and ask them to add it: Binance
App → Wallet → Settings → Address Book (a label such as "universe names" helps). Wait until they say it is done.

## 2. Confirm with the user

Say: "I will send 0.0001 BNB from `<your BSC address>` to UniverseNames `<address>`. The contract sends the
0.0001 BNB straight back in the same transaction; you pay only the network fee. Send? (yes / no)". Go on only on
a clear yes in the user's next message.

## 3. Send

```bash
baw wallet send --amount 0.0001 --recipient <UniverseNames address> --binanceChainId 56 --tokenAddress 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE --json
```

- Native BNB only (`0xEeee...EEeE`). **Never send USDT, USDC or any other token to UniverseNames: it cannot send
  tokens back and has no withdraw, so they are lost.**
- Never use `--max`.
- If `wallet send` refuses (address book, risk check, limit), show the error as returned and stop.

## 4. After

`txHash` means submitted, not confirmed: `baw wallet tx-history --tx <txHash> --json`. Once confirmed,
`$API/api/names/check?address=<your BSC address>` shows `checkedIn: true`, and the site's stats page
(`https://universe-names.vercel.app/stats`) counts the wallet. Checking in again works but is counted once.
