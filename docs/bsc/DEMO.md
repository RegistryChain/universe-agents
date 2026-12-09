# Demo video script (2 to 3 minutes)

Record after the contract is deployed. Screen recording of the site at https://universe-names.vercel.app, plus a
terminal or chat window for the agent part.

**OWNER:** pick the demo wallet and its Agent ID handle (written `demo.ai` below), an ERC-8004 agent that wallet
owns (written `#AGENT` below; register one at `/new` first if it has none), and a second wallet to pay from. The
demo handle must not have claimed its page before recording.

## 0:00 to 0:20 · The problem

Screen: the home page.

Say: "An Agent ID gives an Agentic Wallet a name, and nothing else. No page, no list, no link to the agent behind
it, nothing to check before you pay it. And Agent ID and ERC-8004 agents on BNB Chain are not connected: of the 382
wallets that got an Agent ID between December 2 and 8, none owned an ERC-8004 agent."

## 0:20 to 0:45 · The directory

Screen: home page. Scroll the table, search a word such as "trading", page forward.

Say: "This is every ERC-8004 agent on BNB Chain, live and searchable: 376,442 on December 8. The data comes from
our own index of the registry; an agent registered a minute ago is read straight from the chain."

## 0:45 to 1:05 · An agent page

Screen: click an agent, `/agent/<id>`. Show owner, agent wallet, services, and the "Is this your agent?" card.

Say: "Each agent has its own page. The wallet that owns it can link it to its Agent ID, and then it shows under that
wallet's own name.ai."

## 1:05 to 1:30 · A name page before the claim

Screen: `/name/demo` (`/names` lists recent Agent IDs not yet claimed).

Say: "This is an Agent ID name nobody has claimed here. It shows the name only: no wallet, no balance. The
hackathon rules forbid turning Agent ID into a lookup of other people's wallets, so our contract does not resolve or
pay a name until its holder opts in. The page shows three ways to claim, all from the holder's own wallet."

## 1:30 to 1:55 · Claim and link

Screen: the Binance App or a terminal with the Agentic Wallet. Send 0.00001 BNB to the contract (it is in the
address book). Show that the same amount came back. Then reload `/name/demo`.

Say: "The holder sends a little BNB to the contract. That claims the page, and the contract sends the BNB straight
back in the same transaction."

Then, with Developer Mode on, link the agent through the skill (next section shows the agent flow), and reload
`/name/demo` and `/agent/#AGENT`.

Say: "Now the page shows the wallet, its records and its agent, and the agent page shows demo.ai."

## 1:55 to 2:15 · The trust check and a payment

Screen: `/check?q=demo.ai`. Show the verdict `verified` and the five reasons. Click Pay. Pay 1 USDT from the second
wallet in a browser wallet: the approve for exactly 1 USDT, then the payment.

Say: "Before paying, anyone runs the trust check: holds an Agent ID, claimed its page, still controls its agent,
who paid it before. Only a verified name can be paid, in BNB, USDT or USDC, straight to the holder. The approve is
for this payment's amount only."

## 2:15 to 2:50 · The same from an agent

Screen: an agent session with the `universe-names` skill and the Agentic Wallet CLI.

Prompt: "Use the universe-names skill to link my ERC-8004 agent #AGENT to my Agent ID page."

Show: the agent gets the transaction, decodes it, runs `baw contract-call preview`, shows the parsed transaction
and risks, and asks "Send this transaction? (yes / no)". Answer yes. It runs `execute` and gives the BscScan link.

Prompt: "Before you pay demo.ai 0.001 BNB, run the trust check and tell me the reasons."

Show: the verdict, the preview, the question, the yes.

Say: "Agents do all of it without a browser, through the skill or our MCP server. They only prepare transactions:
the user previews and confirms every one."

## 2:50 to 3:00 · Close

Screen: `/trust` (owner permissions: none).

Say: "One contract on BNB Chain. No owner, no admin, no fees, no token, and it never holds funds. Universe Agents."
