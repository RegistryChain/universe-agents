# Link (or unlink) your ERC-8004 agent

Ties the page of your Agent ID name to an ERC-8004 agent on BNB Chain (IdentityRegistry
`0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`). The contract accepts the link only when your wallet is the agent's
`ownerOf` or its `getAgentWallet`, and the trust check re-reads that live every time (`agentStillControlled`).
Needs: an Agent ID in your wallet, Developer Mode on. The first link also claims your page ([claim.md](claim.md)).

## Link

1. Ask the user for the agent id (a whole number), or take it from `/api/names/registered` right after
   [register-agent.md](register-agent.md). Never guess it. No agent yet: [register-agent.md](register-agent.md).
2. Calldata:

   ```bash
   curl -sG "https://universe-names.vercel.app/api/names/calldata" \
     --data-urlencode action=linkAgent --data-urlencode agentId=<agent id>
   ```

3. Follow "Every transaction: the one flow" in [SKILL.md](../SKILL.md): `data` starts with `0xf1b584b5`, `value`
   is `"0"`. If preview fails in simulation, your wallet most likely does not control that agent
   (`NotAgentController`): show the error as returned and stop.
4. After: `$API/api/names/check?address=<your BSC address>` shows `agentLinked: true`, `agentId` and
   `agentStillControlled: true`.

A new link replaces an earlier one.

## Unlink

```bash
curl -sG "https://universe-names.vercel.app/api/names/calldata" --data-urlencode action=unlinkAgent
```

`data` starts with `0x4eff1692`, `value` is `"0"`. Same flow. Preview fails with `NoAgent` when nothing is linked.
