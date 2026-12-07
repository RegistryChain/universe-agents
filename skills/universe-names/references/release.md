# Release your name

Frees your wallet's universe name. Needs: Developer Mode on. Nobody else can release it for you.

Before asking for a yes, tell the user plainly:

- Anyone with a new permit may claim `<label>.universe.eth` after this. Getting it back is not guaranteed.
- Payments by that name stop reaching this wallet as soon as the release is confirmed.
- Your text records and agent link stay on your wallet address (they are keyed by address, not by name) and come
  back with any name you claim later. To remove them, clear each record ([records.md](records.md), empty value)
  and unlink the agent ([link-agent.md](link-agent.md)) first.

## Calldata

```bash
curl -sG "https://universe-names.vercel.app/api/names/calldata" --data-urlencode action=release
```

Follow "Every transaction: the one flow" in [SKILL.md](../SKILL.md): `data` starts with `0x86d1a69f`, `value` is
`"0"`. The question names the label: "Release `<label>.universe.eth`? (yes / no)". Preview fails with `NoName`
when the wallet has no name.

## After

`$API/api/names/check?address=<your BSC address>` shows `label: null`. The wallet can claim a new name
([claim.md](claim.md)).
