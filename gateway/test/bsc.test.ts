import { describe, expect, it } from "vitest";
import { decodeAbiParameters, decodeFunctionResult, encodeFunctionData, namehash, toHex, type Address, type Hex } from "viem";
import { packetToBytes } from "viem/ens";
import { BSC_COIN_TYPE, BSC_REGISTRY_7930, type UniverseNamesReader } from "../src/bsc.js";
import { loadConfig } from "../src/config.js";
import { answer, resolverAbi } from "../src/resolve.js";
import { MemoryEntityStore } from "../src/store.js";

const HOLDER = "0x5555555555555555555555555555555555555555" as Address;
const ETH_AGENT = "0x848ce069f1f4f1a8f2a422eb2c849b5de29ef5fe";
const store = new MemoryEntityStore([
  { _id: "acme-ops.ai.registry.test", _agentKey: "eip155:1:167", name: "Acme Ops", addr: { "60": ETH_AGENT } },
]);
const U = { label: "universe", rootRecord: "", rootAddr: "0x6719a70e3B9652d0Cd3D4Cd28A93556497e2bF96", nameSuffixes: ["ai.registry.test"], chainIds: [1] };

/** Fake UniverseNames: `labels` maps a label to its `resolve` answer; texts are the holder's own records. */
function fakeReader(labels: Record<string, { verified: boolean; agentId?: bigint }>, texts: Record<string, string> = {}) {
  const calls: string[] = [];
  const reader: UniverseNamesReader = {
    async resolve(label) {
      calls.push(label);
      const hit = labels[label];
      return hit
        ? { holder: HOLDER, verified: hit.verified, agentId: hit.agentId ?? 0n, agentLinked: hit.agentId !== undefined }
        : { holder: "0x0000000000000000000000000000000000000000", verified: false, agentId: 0n, agentLinked: false };
    },
    text: async (holder, key) => (holder === HOLDER ? (texts[key] ?? "") : ""),
  };
  return { reader, calls };
}

const failingReader: UniverseNamesReader = {
  resolve: () => Promise.reject(new Error("BNB Chain RPC down")),
  text: () => Promise.reject(new Error("BNB Chain RPC down")),
};

const dns = (name: string) => toHex(packetToBytes(name));
const resolve = (name: string, inner: Hex) => encodeFunctionData({ abi: resolverAbi, functionName: "resolve", args: [dns(name), inner] });
const addrCall = (name: string) => encodeFunctionData({ abi: resolverAbi, functionName: "addr", args: [namehash(name)] });
const coinCall = (name: string, coin: bigint) => encodeFunctionData({ abi: resolverAbi, functionName: "addr", args: [namehash(name), coin] });
const textCall = (name: string, key: string) => encodeFunctionData({ abi: resolverAbi, functionName: "text", args: [namehash(name), key] });
const asAddr = (r: Hex) => decodeFunctionResult({ abi: resolverAbi, functionName: "addr", args: [namehash("x")], data: r }).toLowerCase();
const asBytes = (r: Hex) => decodeAbiParameters([{ type: "bytes" }], r)[0];
const asString = (r: Hex) => decodeAbiParameters([{ type: "string" }], r)[0];
const ZERO = "0x0000000000000000000000000000000000000000";

const addrOf = async (name: string, bsc?: UniverseNamesReader) => asAddr((await answer(resolve(name, addrCall(name)), store, U, { bsc })).result);
const textOf = async (name: string, key: string, bsc?: UniverseNamesReader) =>
  asString((await answer(resolve(name, textCall(name, key)), store, U, { bsc })).result);

describe("BNB Chain names: <label>.universe.eth from UniverseNames", () => {
  it("is off while UNIVERSE_NAMES_BSC_ADDRESS is unset", async () => {
    const env = { GATEWAY_V2_PRIVATE_KEY: `0x${"11".repeat(32)}`, ENTITY_STORE_URL: "mongodb://localhost/test", ENTITY_STORE_DB: "agents", ENTITY_NAME_SUFFIXES: "ai.registry.test", POC_LABEL: "universe", POC_ROOT_ADDR: U.rootAddr };
    expect(loadConfig({ ...env, BSC_RPC_URL: "https://example.test" }).bsc).toBeUndefined();
    expect(loadConfig({ ...env, UNIVERSE_NAMES_BSC_ADDRESS: HOLDER }).bsc).toEqual({ address: HOLDER, rpcUrl: "https://bsc-rpc.publicnode.com" });
    expect(() => loadConfig({ ...env, UNIVERSE_NAMES_BSC_ADDRESS: "0x1234" })).toThrow(/UNIVERSE_NAMES_BSC_ADDRESS/);
    // Without a reader an unknown name answers as today: nothing.
    expect(await addrOf("alice-agent.universe.eth")).toBe(ZERO);
  });

  it("an Ethereum agent name always wins, and is answered without asking BNB Chain", async () => {
    const { reader, calls } = fakeReader({ "acme-ops": { verified: true } }, { name: "Squatter" });
    expect(await addrOf("acme-ops.universe.eth", reader)).toBe(ETH_AGENT);
    expect(await textOf("acme-ops.universe.eth", "name", reader)).toBe("Acme Ops");
    expect(calls).toEqual([]);
  });

  it("a verified name answers the holder for coin 60 and BNB Chain, its own text records, and its linked agent", async () => {
    const texts = { description: "Pays invoices", url: "https://alice.example", avatar: "https://alice.example/a.png", owner: "0x1111111111111111111111111111111111111111", "owner-kyc": "zkpassport", "agent-wallet": "0x2222222222222222222222222222222222222222" };
    const { reader } = fakeReader({ "alice-agent": { verified: true, agentId: 42n } }, texts);
    const name = "alice-agent.universe.eth";
    expect(await addrOf(name, reader)).toBe(HOLDER);
    expect(asBytes((await answer(resolve(name, coinCall(name, BSC_COIN_TYPE)), store, U, { bsc: reader })).result)).toBe(HOLDER);
    expect(BSC_COIN_TYPE).toBe(0x80000000n | 56n); // ENSIP-11
    expect(await textOf(name, "description", reader)).toBe("Pays invoices");
    expect(await textOf(name, "url", reader)).toBe("https://alice.example");
    expect(await textOf(name, "avatar", reader)).toBe("https://alice.example/a.png");
    expect(await textOf(name, `agent-registration[${BSC_REGISTRY_7930}][42]`, reader)).toBe("1");
    expect(await textOf(name, `agent-registration[${BSC_REGISTRY_7930}][43]`, reader)).toBe("");
    // Attested keys never come from the holder's own records.
    expect(await textOf(name, "owner", reader)).toBe("");
    expect(await textOf(name, "owner-kyc", reader)).toBe("");
    expect(await textOf(name, "agent-wallet", reader)).toBe("");
    // One multicall: every value in one answer.
    const multi = encodeFunctionData({ abi: resolverAbi, functionName: "multicall", args: [[textCall(name, "description"), coinCall(name, 60n)]] });
    const [results] = decodeAbiParameters([{ type: "bytes[]" }], (await answer(resolve(name, multi), store, U, { bsc: reader })).result);
    expect(asString(results[0]!)).toBe("Pays invoices");
    expect(asBytes(results[1]!)).toBe(HOLDER);
  });

  it("no ENSIP-25 link when the holder linked no agent", async () => {
    const { reader } = fakeReader({ "alice-agent": { verified: true } });
    expect(await textOf("alice-agent.universe.eth", `agent-registration[${BSC_REGISTRY_7930}][0]`, reader)).toBe("");
  });

  it("an unverified or unclaimed name answers nothing; .ai and other non-labels never reach BNB Chain", async () => {
    const { reader, calls } = fakeReader({ "lapsed-agent": { verified: false } }, { description: "still set" });
    expect(await addrOf("lapsed-agent.universe.eth", reader)).toBe(ZERO);
    expect(await textOf("lapsed-agent.universe.eth", "description", reader)).toBe("");
    expect(await addrOf("nobody-here.universe.eth", reader)).toBe(ZERO);
    expect(await addrOf("alice.ai.universe.eth", reader)).toBe(ZERO);
    expect(await addrOf("abc.universe.eth", reader)).toBe(ZERO); // shorter than the 5-byte label rule
    expect(calls).toEqual(["lapsed-agent", "lapsed-agent", "nobody-here"]);
  });

  it("a BNB Chain error does not break Ethereum names", async () => {
    expect(await addrOf("acme-ops.universe.eth", failingReader)).toBe(ETH_AGENT);
    expect(await addrOf("universe.eth", failingReader)).toBe(U.rootAddr.toLowerCase());
    // A name only BNB Chain could answer fails (HTTP 500) rather than signing an empty answer.
    await expect(addrOf("alice-agent.universe.eth", failingReader)).rejects.toThrow(/RPC down/);
  });
});
