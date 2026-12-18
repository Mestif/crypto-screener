import assert from "node:assert/strict";
import test from "node:test";
import { createCoinGlassClient } from "./coinglass.ts";

const row = {
  exchange_name: "Binance", instrument_id: "BTCUSDT", symbol: "BTC/USDT",
  open_interest_usd: 900, funding_rate: 0.01, next_funding_time: 1795536000000,
  long_liquidation_usd_24h: 0, short_liquidation_usd_24h: null, long_volume_quantity: 123,
  open_interest_volume_radio: 0.7
};
function success(data: unknown[] = [row]) { return Response.json({ code: "0", data }); }

test("CoinGlass sends no request without a server key or valid symbol", async () => {
  const request = async () => assert.fail("Market provider should not be called");
  assert.deepEqual(await createCoinGlassClient(undefined, request)("BTCUSDT"), { status: "not-configured" });
  assert.deepEqual(await createCoinGlassClient("test", request)("BTCUSDT&symbol=ETH"), { status: "not-covered" });
});

test("CoinGlass requires the exact futures contract and does not strip bundle multipliers", async () => {
  const get = createCoinGlassClient("test", async (input, options) => {
    assert.equal(new URL(String(input)).searchParams.get("symbol"), "1000PEPE");
    assert.equal(new Headers(options?.headers).get("CG-API-KEY"), "test");
    assert.equal(options?.redirect, "error");
    return success([{ ...row, instrument_id: "PEPEUSDT" }, { ...row, exchange_name: "OKX", instrument_id: "1000PEPEUSDT" }]);
  });
  assert.deepEqual(await get("1000PEPEUSDT"), { status: "not-covered" });
});

test("CoinGlass preserves percent points, real zeros and missing fields, deduplicates contracts", async () => {
  const get = createCoinGlassClient("test", async () => success([
    row, { ...row, exchange_name: "binance" },
    { ...row, exchange_name: "OKX", instrument_id: "BTC-USDT-SWAP", open_interest_usd: 1000 }
  ]));
  const { status, snapshot } = await get("BTCUSDT");
  assert.equal(status, "ready");
  assert.equal(snapshot?.markets.length, 2);
  assert.equal(snapshot?.markets[0].exchange, "OKX");
  const binance = snapshot?.markets.find(market => market.id === snapshot.binanceId);
  assert.equal(binance?.funding, 0.01);
  assert.equal(binance?.nextFunding, 1795536000000);
  assert.equal(binance?.longLiquidations, 0);
  assert.equal(binance?.shortLiquidations, null);
  assert.equal(binance?.buyCount, 123);
  assert.equal(binance?.oiVolumeRatio, 0.7);
});

test("CoinGlass shares in-flight requests, keeps fresh results, and bounds stale data", async () => {
  let calls = 0, now = 1_000, offline = false;
  const get = createCoinGlassClient("test", async () => {
    calls++;
    return offline ? Response.json({ code: "500" }) : success();
  }, () => now);
  const [first, second] = await Promise.all([get("BTCUSDT"), get("BTCUSDT")]);
  assert.equal(calls, 1);
  assert.equal(first, second);
  assert.deepEqual(await get("BTCUSDT"), first);
  assert.equal(calls, 1);
  offline = true;
  now += 60_000;
  assert.deepEqual(await get("BTCUSDT"), { status: "unavailable", snapshot: first.snapshot });
  assert.equal(calls, 2);
  now += 15 * 60_000;
  assert.deepEqual(await get("BTCUSDT"), { status: "unavailable" });
});

test("CoinGlass honors provider cooldown across symbols and never leaks provider errors", async () => {
  let calls = 0, now = 1_000;
  const get = createCoinGlassClient("test", async () => ++calls === 1
    ? Response.json({ code: "429" }, { headers: { "Retry-After": "120" } })
    : Response.json({ code: "400", msg: "Invalid API key provided: test" }), () => now);
  assert.deepEqual(await get("BTCUSDT"), { status: "rate-limited" });
  now += 119_000;
  assert.deepEqual(await get("ETHUSDT"), { status: "rate-limited" });
  assert.equal(calls, 1);
  now += 1_000;
  assert.deepEqual(await get("ETHUSDT"), { status: "restricted" });
  assert.deepEqual(await get("SOLUSDT"), { status: "restricted" });
  assert.equal(calls, 2);
});
