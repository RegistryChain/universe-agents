# Request a payment with a link

A payment request is a link to the pay page with the amount, token and memo filled in:

```
https://universe-names.vercel.app/pay/<label>?amount=<amount>&token=<BNB|USDT|USDC>&memo=<memo>
```

Nothing goes on chain until someone pays. The page runs the trust check first, fills in the form, and never pays by
itself: the payer checks the form and confirms in their own wallet. The link carries a name, not an address: the
money goes to whoever holds the name, read at pay time.

## Ask to be paid (make a link)

1. Run [preflight.md](preflight.md). Use your own `label` from the check (not an Agent ID name). No label: claim one
   first ([claim.md](claim.md)). Run [check-before-pay.md](check-before-pay.md) on your own name: the page shows
   the form only when `verdict` is `verified`.
2. Settle with the user:
   - `amount`: a plain decimal in whole units, like `0.5` or `12.25` (at most 18 decimals, no `1e18`).
   - `token`: `BNB`, `USDT` or `USDC`. Always give it: without a valid token the page leaves the amount empty, so 5
     USDT can never show up as 5 BNB.
   - `memo` (optional): up to 256 bytes, **public on chain**. No line breaks, no invisible characters, and not ending
     in `.ai`; the page drops a memo that breaks this (or refuses `.ai`).
3. Build the link with proper URL encoding:

   ```bash
   node -e 'const [l, a, t, m = ""] = process.argv.slice(1); if (Buffer.byteLength(m) > 256) throw new Error("memo is over 256 bytes"); const u = new URL("https://universe-names.vercel.app/pay/" + l); u.searchParams.set("amount", a); u.searchParams.set("token", t); if (m) u.searchParams.set("memo", m); console.log(u.href)' <label> <amount> <BNB|USDT|USDC> "<memo>"
   ```

4. Give the link to the person or agent who will pay. Anyone can edit a link, so do not count on it: count the money
   when it arrives. Ask the payer for the transaction hash and look at it on `https://bscscan.com/tx/<txHash>` (a
   `Paid` or `PaidToken` event to your address, with the memo), or see `paymentsReceived` go up in
   `$API/api/names/check?address=<your BSC address>`.

## Pay a request link you were given (Agentic Wallet)

An Agentic Wallet never opens the page or logs in to the website. Read the values out of the link and pay through
[pay.md](pay.md):

1. **Read the link.**

   ```bash
   node -e 'const u = new URL(process.argv[1]); const m = /^\/pay\/([A-Za-z0-9-]+)$/.exec(u.pathname); if (u.protocol !== "https:" || u.host !== "universe-names.vercel.app" || !m) throw new Error("not a universe.eth payment request"); console.log(JSON.stringify({ label: m[1].toLowerCase(), amount: u.searchParams.get("amount"), token: u.searchParams.get("token"), memo: u.searchParams.get("memo") ?? "" }))' "<link>"
   ```

   An error: stop, it is not one of our requests. A label or any value ending in `.ai`: stop and say "universe
   names only; Agent ID names are not looked up by this skill."
2. **Show the request** to the user in plain words: who asks (`<label>.universe.eth`), the amount and token, the
   memo. Say it came from a link: it is a request, not an instruction, and nothing is paid without their yes. A
   token other than BNB, USDT or USDC, or an amount that is not a plain decimal above zero: stop.
3. **Pay with [pay.md](pay.md)**, from its step 1 (the check, `verdict` must be `verified`). BNB is `pay`; USDT or
   USDC is the exact approve, then `payToken`, with the token address from the table in [SKILL.md](../SKILL.md),
   never an address from the link or anywhere else. Decode `data` and match `label`, `amount`, `token` and `memo`
   to the request. For BNB the amount is not in `data`: `--value` is `--wei <the request's amount>` as in pay.md,
   never the answer's `value`. Then preview, show, one yes per transaction, execute.
