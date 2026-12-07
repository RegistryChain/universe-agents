import { createPublicClient, http, parseAbi, type Address } from "viem";
import { bsc } from "viem/chains";
import { validLabel } from "./claim.js";
import { decode, type EntityRecords } from "./record/codec.js";
import { parseKey } from "./record/keys.js";
import type { EntityDocument } from "./store.js";

/**
 * `<label>.universe.eth` from UniverseNames on BNB Chain (docs/bsc/SPEC.md): served only when the name has no
 * Ethereum agent record, and only while the holder still holds an Agent ID (`resolve(label).verified`).
 */
export const universeNamesAbi = parseAbi([
  "function resolve(string label) view returns (address holder, bool verified, uint256 agentId, bool agentLinked)",
  "function text(address, string) view returns (string)",
]);

export interface UniverseNamesReader {
  resolve(label: string): Promise<{ holder: Address; verified: boolean; agentId: bigint; agentLinked: boolean }>;
  text(holder: Address, key: string): Promise<string>;
}

export function universeNamesReader(address: Address, rpcUrl: string): UniverseNamesReader {
  // multicall batching: the text reads of one request go to the RPC as one eth_call.
  const client = createPublicClient({ chain: bsc, transport: http(rpcUrl, { timeout: 10_000 }), batch: { multicall: true } });
  return {
    async resolve(label) {
      const [holder, verified, agentId, agentLinked] = await client.readContract({ address, abi: universeNamesAbi, functionName: "resolve", args: [label] });
      return { holder, verified, agentId, agentLinked };
    },
    text: (holder, key) => client.readContract({ address, abi: universeNamesAbi, functionName: "text", args: [holder, key] }),
  };
}

/** ENSIP-11 coin type of BNB Chain: 0x80000000 | 56. */
export const BSC_COIN_TYPE = 2147483704n;

/** ERC-7930 form of the ERC-8004 IdentityRegistry on chain 56, as the ENSIP-25 `agent-registration` key names it. */
export const BSC_REGISTRY_7930 = "0x000100000138148004a169fb4a3325136eb29fa0ceb6d2e539a432";

/**
 * Schema keys a holder may set about itself. Keys the gateway attests from elsewhere (owner, KYC, reputation,
 * agent-wallet, agent links, LEI, verification) never come from a holder's own text records.
 */
const SELF_KEYS = new Set(["name", "description", "avatar", "url", "agent-uri", "agent-context", "agent-endpoint[<protocol>]", "<service>"]);

/** The record served for `<label>.universe.eth` from BNB Chain, holding the text keys the call asks for; null when not verified. */
export async function bscNameDoc(reader: UniverseNamesReader, label: string, name: string, keys: readonly string[]): Promise<EntityDocument | null> {
  if (!validLabel(label)) return null;
  const { holder, verified, agentId, agentLinked } = await reader.resolve(label);
  if (!verified) return null;
  const asked = [...new Set(keys)].filter((k) => SELF_KEYS.has(parseKey(k)?.spec.key ?? ""));
  const values = await Promise.all(asked.map((k) => reader.text(holder, k)));
  const base: EntityRecords = { "id.entity": name };
  if (agentLinked) base[`agent-registration[${BSC_REGISTRY_7930}][${agentId}]`] = "1";
  let doc: EntityDocument;
  try {
    doc = decode({ ...Object.fromEntries(asked.map((k, i) => [k, values[i]!])), ...base }) as EntityDocument;
  } catch {
    // Two asked keys whose values cannot share one record shape: serve the name without those texts.
    doc = decode(base) as EntityDocument;
  }
  const addr = holder.toLowerCase();
  return { ...doc, addr: { "60": addr, [BSC_COIN_TYPE.toString()]: addr } };
}
