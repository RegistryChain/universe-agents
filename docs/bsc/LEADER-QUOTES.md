# Leader quotes: sources and checks

Data file: `site/src/components/wow/leaders.data.ts`. Photos: `site/public/leaders/`.
Researched 2026-12-09. Every quote below was copied from a source opened in this session. None of these people endorse Open Agent; these are their public statements on the topic.

**How X posts were checked:** each post was fetched by its ID from X's own embed endpoint (`cdn.syndication.twimg.com/tweet-result?id=…`, the data behind X's embedded posts), which returns the author handle, the timestamp and the post text. The quote was compared with that text character by character. Vitalik's post is a long post, so the embed endpoint returns only its first part. That quote was read on x.com itself in Chrome, from the post body on the page.

**Cuts:** "…" marks text dropped before or after the quote. Links at the end of a post (t.co) are left out and not marked.

---

## 1. Yi He, Co-founder, Binance (2026-10-20)

> Agent ID — 您的 Agent 唯一名称 在 Binance App 中领取您的专属 Agent ID

- Source: https://x.com/heyibinance/status/2112563848020689152 (X post, 2026-10-20 15:17 UTC)
- Check: X embed endpoint returned author `heyibinance` / "Yi He" and the text `Agent ID — 您的 Agent 唯一名称\n在 Binance App 中领取您的专属 Agent ID\n<links>`. The only change is that the line break became a space.
- **The quote is in Chinese and must stay that way.** Do not add an English translation as if it were her words. If the page needs English, drop this entry. Her X bio reads "Co-Founder & Chief Customer Service Officer @Binance". Press in 2026 also calls her co-CEO, so "Co-founder" is the safe title.
- Photo: `yi-he.jpg`, from her own X profile picture (pbs.twimg.com/profile_images/2044437684144291841/vDSm1Vh9_400x400.jpg).

## 2. Winson Liu, Global Head of Binance Wallet, Binance (2026-04-24)

> …Agentic Wallet is designed to give users and developers a secure, practical way to let AI Agents take action on-chain.

- Source: https://mpost.io/binance-wallet-launches-agentic-wallet-a-secure-keyless-solution-for-ai-agent-driven-asset-management/ (published 2026-04-24, per the page's datePublished)
- Check: downloaded the article HTML and found: "“At Binance, we see AI as key to making digital asset opportunities more accessible. Agentic Wallet is designed to give users and developers a secure, practical way to let AI Agents take action on-chain.” said Winson Liu, Global Head of Binance Wallet in a written statement." The first sentence is cut ("…").
- **Weakest source on the list:** a news outlet printing a written statement. I did not find the same words on binance.com. Cryptonews has the same quote with lower-case "AI agents"; this entry follows Mpost's casing.
- Photo: none. I could not confirm which X account is his.

## 3. Nina Rong, Executive Director of Growth, BNB Chain (2026-07-01)

> With Amazon Bedrock AgentCore as the runtime, BNB Chain will unlock an entirely new category: AI agents as owned, tradeable, persistent digital entities…

- Source: https://chainwire.org/2026/07/01/bnb-chain-launches-bnb-agent-studio-the-ai-agent-infrastructure-behind-smart-money/ (BNB Chain press release on BNB Agent Studio, via Chainwire, dated Dubai, 2026-07-01)
- Check: downloaded the release HTML. The text reads "‘’With Amazon Bedrock AgentCore as the runtime, BNB Chain will unlock an entirely new category: AI agents as owned, tradeable, persistent digital entities. This vision will enable agents to be paused, …” Nina continued." Her title appears in the same release: "said Nina Rong, Executive Director of Growth at BNB Chain". The following sentence is cut ("…").
- Other line from the same release, if wanted: "Building an autonomous AI agent has typically meant assembling a fragile stack of four or more separate vendor integrations: a wallet, an identity layer, payments, an AI model, and hosting." (188 characters)
- Photo: none. I did not find an official BNB Chain team or press photo in the time available.

## 4. Changpeng Zhao (CZ), Founder, Binance (2026-03-09)

> AI agents will make 1 million times more payments than humans, and they will use crypto.

- Source: https://x.com/cz_binance/status/2030984617109664061 (X post, 2026-03-09 12:30 UTC)
- Check: X embed endpoint, author `cz_binance`. The text matches exactly; this is the whole post. I found the post ID in the embed on cryptorank.io.
- Photo: `cz.jpg`, from his own X profile picture (…/2041696316451909632/7K4xEnRE_400x400.jpg). It is a real photo (black and white).

## 5. Davide Crapis, AI Lead (dAI Team), Ethereum Foundation, ERC-8004 co-author (2026-01-27)

> Ethereum is in the unique position to be the platform that secures and settles AI-to-AI interactions. The ERC-8004 standard is coming to mainnet.

- Source: https://x.com/DavideCrapis/status/2016197756142899638 (X post, 2026-01-27 17:12 UTC)
- Check: X embed endpoint, author `DavideCrapis`. This is the whole post (line break dropped). His bio: "AI Lead at Ethereum Foundation · dAI Team". His co-authorship is listed on eips.ethereum.org/EIPS/eip-8004.
- Photo: none. His X picture is a cartoon, not a photo, so I did not use it.

## 6. Marco De Rossi, AI Lead, MetaMask, ERC-8004 co-author (2025-10-09)

> LIVE NOW: AI Agents can discover and trust each other without a central intermediary. This lays the foundation for open agent economies.…

- Source: https://x.com/marco_derossi/status/1976257886390002116 (X post, 2025-10-09 12:06 UTC, the ERC-8004 v1 launch)
- Check: X embed endpoint, author `marco_derossi`. The post continues "ERC-8004 v1, co-authored with @DavideCrapis …", so the end is cut ("…").
- Role: at the time he was AI Lead at MetaMask. His bio today reads "CEO, @LevantoLabs … Prev: AI Lead, @MetaMask … (I authored ERC-8004)". The role in the data file is the one he held on the date of the post.
- Photo: `marco-de-rossi.jpg`, from his own X profile picture (…/1832479119591743488/XPqsqZ4N_400x400.jpg).

## 7. Vitalik Buterin, Co-founder, Ethereum (2026-02-09)

> …The goal here is to enable AIs to interact economically, which makes viable more decentralized AI architectures (as opposed to non-economic coordination between AIs that are all designed and run by one organization "in-house")…

- Source: https://x.com/VitalikButerin/status/2020963864175657102 (long X post, 2026-02-09 20:51 UTC, section "Ethereum as an economic layer for AI-related interactions", which lists "ERC-8004, AI reputation ideas")
- Check: opened the post on x.com in Chrome and read the post body from the page: "The goal here is to enable AIs to interact economically, which makes viable more decentralized AI architectures (as opposed to non-economic coordination between AIs that are all designed and run by one organization "in-house"). Economies not for the sake of economies, …". It matches the fxtwitter copy. The embed endpoint confirmed the author and date. Cut at both ends ("…"). This is the longest quote at 228 characters, under the 240 limit.
- Photo: `vitalik-buterin.jpg`, from Wikimedia Commons, "Vitalik Buterin TechCrunch London 2015 (cropped)" by John Phillips for TechCrunch, CC BY 2.0 (https://commons.wikimedia.org/wiki/File:Vitalik_Buterin_TechCrunch_London_2015_(cropped).jpg), cropped square to 400×400. The credit is shown under the section on the home page. His X picture is an illustrated creature, not a photo.

## 8. Brian Armstrong, Co-founder & CEO, Coinbase (2026-03-09)

> Very soon there are going to be more AI agents than humans making transactions. They can’t open a bank account, but they can own a crypto wallet. Think about it.

- Source: https://x.com/brian_armstrong/status/2031021867973194172 (X post, 2026-03-09 14:58 UTC)
- Check: X embed endpoint, author `brian_armstrong`. This is the whole post (line break dropped).
- Photo: `brian-armstrong.jpg`, from the official Coinbase About page (coinbase.com/about, leadership image "Brian Armstrong", served from images.ctfassets.net/o10es7wu5gm1/71vDnihfrSiX76OGkMxSng/…/BRIAN_ARMSTRONG_01.jpg). His X picture is a CryptoPunk, so I did not use it.

---

## Photos

Each photo was downloaded with curl, opened with ImageMagick `identify` (all were real JPEGs; the `file` command is not installed on this machine), cropped to 200×200, stripped of metadata and saved as JPEG. All are between 4.8 and 8.8 KB. They were viewed by eye: each is a real photo of the named person.

## Candidates rejected

- **Richard Teng (Binance co-CEO):** press reports quote "Crypto is the currency for AI" and similar lines from Consensus HK and interviews, but I found no primary source (his own post, a Binance page or a transcript) with the words. Searches for his X posts returned Teng Yan, a different person.
- **Yi He in English:** her Agent ID post is in Chinese only. The English line news sites print, "Agent ID — Your Agent's unique name", is X's machine translation, not her words.
- **CZ on Agent ID:** I found no post by CZ about Agent ID or `.ai` names. His Davos lines ("The native currency of AI agents will be cryptocurrency") come only from secondary press, so they were not used.
- **SPACE ID founders:** I found no quote from a named SPACE ID founder about Agent ID. The Agent ID posts are from the @spaceidprotocol company account, not a person.
- **Binance Wallet and BNB Chain company accounts** ("Agent ID is here 🪪 …", "The AI Agent Economy has arrived on BNB Chain."): these are organisations, not people, so they were left out. The Feb 2026 BNB Chain ERC-8004 press release quotes no named person.
- **Jesse Pollak:** his agent posts are about specific projects ("two agents just collaborated to buy me pizza on @base"), not identity. The "programmable money" line comes from a Coin Bureau post that also calls him "Coinbase CEO", which is wrong, so it was not trusted.
- **Erik Reppel, Jordan Ellis (ERC-8004 co-authors):** no on-topic quote found in the time available.
- **Sam Altman, Jensen Huang:** not searched; the time went to the on-topic Binance, BNB Chain and ERC-8004 voices first.
- **Brian Armstrong's July 2026 long post** ("AI agents will need their own financial infrastructure …") is real (fxtwitter copy; the embed endpoint confirms its opening), but the March post above is shorter and fully checked, and one quote per person is enough.
- **Crapis via newsletters** ("the truly trustless agents are yet to be unlocked"): a newsletter's own wording, not confirmed as his.
