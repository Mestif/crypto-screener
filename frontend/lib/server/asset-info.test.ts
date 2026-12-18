import { test } from "node:test";
import assert from "node:assert/strict";
import { assetIdentity, assetNumber, classifyAsset, fallbackAssetInfo, getAssetInfo, safeAssetUrl, selectCoin } from "./asset-info.ts";

test("asset classification follows Binance metadata, not ticker spelling", () => {
  const equity = { symbol: "NVDAUSDT", baseAsset: "NVDA", contractType: "TRADIFI_PERPETUAL", underlyingType: "EQUITY" };
  assert.equal(classifyAsset(equity), "Акция / фонд");
  assert.match(fallbackAssetInfo(equity).extract, /процессоры/);
  assert.equal(classifyAsset({ ...equity, underlyingType: "COMMODITY" }), "Товар");
  assert.equal(classifyAsset({ ...equity, underlyingType: undefined }), "TradFi");
  assert.equal(classifyAsset({ ...equity, contractType: "PERPETUAL", underlyingType: "COIN" }), "Криптовалюта");
  assert.equal(selectCoin([{ id: "one", symbol: "same", name: "One" }, { id: "two", symbol: "same", name: "Two" }], "SAME"), undefined);
  assert.equal(selectCoin([{ id: "one", symbol: "other", name: "One" }], "SAME"), undefined);
});

test("metadata deduplicates requests, rejects collisions, handles multipliers and preserves descriptions during provider outages", async () => {
  const original = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = async input => {
    const url = String(input);
    urls.push(url);
    if (url.endsWith("/coins/list")) return Response.json([
      { id: "one", symbol: "dup", name: "One" }, { id: "two", symbol: "dup", name: "Two" },
      { id: "unique", symbol: "unq", name: "Unique" }
    ]);
    if (url.includes("/coins/pepe?")) return Response.json({ id: "pepe", symbol: "pepe", name: "Pepe", description: { en: "Token." }, platforms: { ethereum: "0x123" }, links: { homepage: ["javascript:alert(1)", "https://example.org"], whitepaper: "https://example.org/paper.pdf" }, market_data: { market_cap: { usd: 123 }, circulating_supply: 1000, total_supply: 2000, max_supply: null, max_supply_infinite: false, ath: { usd: 0.01 }, last_updated: "2026-10-13T10:00:00Z" } });
    if (url.includes("/coins/unique?")) return Response.json({ id: "unique", symbol: "unq", name: "Unique", description: { en: "<p>Verified description.</p>" } });
    throw new Error("Provider offline");
  };
  const exchange = (baseAsset: string) => ({ symbol: `${baseAsset}USDT`, baseAsset, contractType: "PERPETUAL", underlyingType: "COIN" });
  try {
    await getAssetInfo({ ...exchange("TSLA"), contractType: "TRADIFI_PERPETUAL", underlyingType: "EQUITY" });
    assert.equal(urls.length, 0, "TradFi should never contact crypto metadata providers");
    const [one, two] = await Promise.all([getAssetInfo(exchange("1000PEPE")), getAssetInfo(exchange("1000PEPE"))]);
    assert.equal(one.title, "Pepe");
    assert.equal(one.identification, "registry");
    assert.equal(one.priceMultiplier, 1000);
    assert.equal(one.fundamentals?.marketCap, 123);
    assert.equal(one.fundamentals?.max, null);
    assert.equal(one.website, "https://example.org/");
    assert.equal(one.contracts[0].network, "ethereum");
    assert.equal(one.links.length, 3);
    assert.deepEqual(one, two);
    assert.equal(urls.length, 1);
    await getAssetInfo(exchange("1000PEPE"));
    assert.equal(urls.length, 1, "reopening metadata should use cache");
    assert.equal((await getAssetInfo(exchange("DUP"))).status, "ambiguous");
    assert.ok(!urls.some(url => /coins\/(one|two)\?/.test(url)), "ambiguous symbols must not pick a project");
    assert.equal((await getAssetInfo(exchange("MISSING"))).status, "unavailable");
    const unique = await getAssetInfo(exchange("UNQ"));
    assert.equal(unique.extract, "Verified description.");
    assert.equal(unique.identification, "candidate");
    assert.equal(urls.filter(url => url.endsWith("/coins/list")).length, 1);
    const btc = await getAssetInfo(exchange("BTC"));
    assert.equal(btc.status, "fallback");
    assert.equal(btc.title, "Bitcoin");
    assert.match(btc.extract, /21 млн/);
    const before = urls.length;
    await getAssetInfo(exchange("BTC"));
    assert.equal(urls.length, before, "failures should be negatively cached");
    globalThis.fetch = async () => { throw new Error("Provider offline"); };
    const recovered = await getAssetInfo(exchange("1000PEPE"), true);
    assert.equal(recovered.fundamentals?.marketCap, one.fundamentals?.marketCap);
    assert.equal(recovered.updatedAt, one.updatedAt, "stale metadata must not claim a new source timestamp");
    assert.equal(recovered.providerStatus, "offline");
  } finally { globalThis.fetch = original; }
});

test("unknown numeric prefixes are not guessed as bundles and missing fundamentals stay missing", () => {
  assert.deepEqual(assetIdentity({ symbol: "1000ABCUSDT", baseAsset: "1000ABC", contractType: "PERPETUAL", underlyingType: "COIN" }), { base: "1000ABC", multiplier: 1 });
  assert.equal(assetNumber(undefined), null);
  assert.equal(assetNumber(null), null);
  assert.equal(assetNumber("0"), null);
  assert.equal(assetNumber(0), 0);
  assert.equal(safeAssetUrl("javascript:alert(1)"), undefined);
  assert.equal(safeAssetUrl("https://name:password@example.org"), undefined);
});
