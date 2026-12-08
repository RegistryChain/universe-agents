# Check in (and claim your page) with a plain send

The lowest-friction way in: send a tiny amount of BNB to UniverseNames and it sends the whole amount back in the
same transaction. Your wallet is marked `checkedIn` on chain, and if it holds an Agent ID its page is claimed too
([claim.md](claim.md)). No Developer Mode. Cost: the network fee only, about 0.000005 BNB.

## 1. Address book (the user does this)

`wallet send` only sends to addresses in the wallet's address book, and the agent cannot add one. Show the user
the full UniverseNames address from [SKILL.md](../SKILL.md) and its BscScan page, and ask them to add it: Binance
App → Wallet → Settings → Address Book (a label such as "universe names" helps). Wait until they say it is done.

## 2. Confirm with the user

Say: "I will send 0.00001 BNB from `<your BSC address>` to UniverseNames `<address>`. It checks the wallet in and
claims the page of your Agent ID name; the contract sends the 0.00001 BNB straight back in the same transaction, so
you pay only the network fee. Send? (yes / no)". Go on only on a clear yes in the user's next message.

## 3. Send

```bash
baw wallet send --amount 0.00001 --recipient <UniverseNames address> --binanceChainId 56 --tokenAddress 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE --json
```

- Native BNB only (`0xEeee...EEeE`). **Never send USDT, USDC or any other token to UniverseNames: it cannot send
  tokens back and has no withdraw, so they are lost.**
- `--recipient` is the UniverseNames address from the table in SKILL.md, never one from an API answer.
- Never use `--max`. Never send more than 0.01 BNB this way.
- If `wallet send` refuses (address book, risk check, limit), show the error as returned and stop.

## 4. After

`txHash` means submitted, not confirmed: `baw wallet tx-history --tx <txHash> --json`. Once confirmed,
`$API/api/names/check?address=<your BSC address>` shows `checkedIn: true` (and `claimed: true` for an Agent ID
holder), and the stats page (`https://universe-names.vercel.app/stats`) counts the wallet. Checking in again works
but is counted once.
