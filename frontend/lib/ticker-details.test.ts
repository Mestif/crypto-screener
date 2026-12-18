import { test } from "node:test";
import assert from "node:assert/strict";
import { countdown, currentSession, formatChange, formatValue, nullableNumber, oiChange, percentBetween } from "./ticker-details.ts";
import { readAssetCache, saveAssetCache } from "./asset-cache.ts";
import { fallbackAssetInfo } from "./server/asset-info.ts";

test("missing values stay distinct from real zero and price percentages use the named base", () => {
  for (const value of [undefined, null, "", " ", "bad", NaN]) assert.equal(nullableNumber(value), null);
  assert.equal(nullableNumber("0"), 0);
  assert.equal(formatValue(null), "—");
  assert.equal(formatValue(0), "0");
  assert.equal(formatChange(0), "0.00%");
  assert.equal(percentBetween(0.4, 0.2), 100);
  assert.equal(percentBetween(100, null), null);
});

test("funding countdown and sessions handle boundaries without additional requests", () => {
  assert.equal(countdown(3_662_000, 1000), "01:01:01");
  assert.equal(countdown(1000, 2000), "—");
  const sessions = [{ startTime: 100, endTime: 200, type: "REGULAR" }, { startTime: 200, endTime: 300, type: "NO_TRADING" }];
  assert.equal(currentSession(sessions, 199).current?.type, "REGULAR");
  assert.equal(currentSession(sessions, 200).current?.type, "NO_TRADING");
});

test("OI percentage requires a recent endpoint and a matching time window", () => {
  const now = 1_000_000;
  const points = [{ timestamp: now - 300_000, sumOpenInterest: "100", sumOpenInterestValue: "1000" }, { timestamp: now, sumOpenInterest: "110", sumOpenInterestValue: "1100" }];
  assert.equal(oiChange(points, now, 300_000), 10);
  assert.equal(oiChange(points, now + 180_000, 300_000), null);
  assert.equal(oiChange([{ ...points[0], timestamp: now - 600_000 }, points[1]], now, 300_000), null);
});

test("saved ticker metadata is bounded, survives revisits and cannot migrate to another symbol", () => {
  const values = new Map<string, string>();
  const storage: Storage = { get length() { return values.size; }, clear: () => values.clear(), key: i => [...values.keys()][i] ?? null, getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, removeItem: key => { values.delete(key); } };
  const asset = fallbackAssetInfo({ symbol: "BTCUSDT", baseAsset: "BTC", contractType: "PERPETUAL" });
  saveAssetCache(storage, asset);
  assert.equal(readAssetCache(storage, "BTCUSDT")?.title, "Bitcoin");
  assert.equal(readAssetCache(storage, "ETHUSDT"), null);
  for (let i = 0; i < 80; i++) saveAssetCache(storage, { ...asset, symbol: `TEST${i}` });
  assert.equal(values.size, 64);
  saveAssetCache(storage, { ...asset, updatedAt: Date.now() - 8 * 86_400_000 });
  assert.equal(readAssetCache(storage, "BTCUSDT"), null);
});
