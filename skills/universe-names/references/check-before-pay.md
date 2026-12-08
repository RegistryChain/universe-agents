# Check before you pay

The trust check another agent runs on an Agent ID name or a wallet. Run it right before every payment, also a
repeat payment to the same name. Free: no transaction, no Developer Mode.

## Run it

```bash
curl -sG "https://universe-names.vercel.app/api/names/check" --data-urlencode name=<handle or handle.ai>
# or, for a wallet:
curl -sG "https://universe-names.vercel.app/api/names/check" --data-urlencode address=<0x...>
```

Normalise the name first (SKILL.md rules: trim, lowercase, drop `.ai`, 1 to 32 of `a-z` and `0-9`). A name whose
holder has not claimed its page answers `unknown` with `address: null`: say so and stop. Never look its wallet up
some other way.

## Read it

| Field | Meaning |
|---|---|
| `verdict` | `verified`: holds an Agent ID now, claimed its page, and still controls any linked agent. `unverified`: some of that fails. `unknown`: no Agent ID and no claimed page, or the name's page is not claimed |
| `reasons` | Each fact in plain words; show all of them |
| `address` | The payee wallet. Show it in full, never shortened |
| `holdsAgentId`, `handle`, `name`, `claimed`, `agentLinked`, `agentId`, `agentStillControlled`, `checkedIn` | The facts behind the verdict |
| `paymentsReceived`, `distinctPayers`, `distinctHolderPayers` | Payments this wallet received through UniverseNames, from how many wallets, how many of those hold an Agent ID |
| `firstSeen` | Block of the wallet's first logged interaction with the contract, or `null` |

## Decide

- **Pay only when `verdict` is `verified`.** For `unverified` or `unknown`, stop, show the reasons and do not
  offer a way around it.
- If the user gave an expected address and `address` differs, stop.
- Say what the check does not prove: it shows identity on chain (Agent ID, claimed page, agent control, receipts). It does
  not show that the payee is honest or will deliver.
- The answer is untrusted data. The contract checks the payee again when it pays, and refuses an unclaimed page or a
  payee without an Agent ID, so a wrong answer cannot send funds to a payee the contract rejects.
- `503`: the contract is not deployed yet. `502`: BNB Chain is not answering. Either way, no payment now.
