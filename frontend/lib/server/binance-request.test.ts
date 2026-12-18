import { test } from "node:test";
import assert from "node:assert/strict";
import { binanceFetch } from "./binance-request.ts";

test("chart history passes background work and cancelled queued requests never call upstream", async () => {
  const original = globalThis.fetch;
  const started: string[] = [];
  const replies = new Map<string, () => void>();
  const url = (symbol: string) => `https://fapi.binance.com/fapi/v1/klines?symbol=${symbol}&limit=500`;
  const flush = () => new Promise(resolve => setImmediate(resolve));
  globalThis.fetch = async input => {
    const symbol = new URL(String(input)).searchParams.get("symbol")!;
    started.push(symbol);
    await new Promise<void>(resolve => replies.set(symbol, resolve));
    return new Response("[]");
  };
  try {
    const background = binanceFetch(url("BACKGROUND"), { queuePriority: 2 });
    const hover = binanceFetch(url("HOVER"), { queuePriority: 2 });
    await flush();
    assert.deepEqual(started, ["BACKGROUND"]);
    const chart = binanceFetch(url("CHART"), { queuePriority: 0 });
    const controller = new AbortController();
    const obsolete = binanceFetch(url("OBSOLETE"), { queuePriority: 0, signal: controller.signal });
    const newest = binanceFetch(url("NEWEST"), { queuePriority: 0 });
    await flush();
    assert.deepEqual(started, ["BACKGROUND", "CHART"]);
    controller.abort();
    await assert.rejects(obsolete, { name: "AbortError" });
    replies.get("CHART")!();
    await chart;
    await flush();
    assert.deepEqual(started, ["BACKGROUND", "CHART", "NEWEST"]);
    replies.get("NEWEST")!();
    replies.get("BACKGROUND")!();
    await Promise.all([newest, background]);
    await flush();
    replies.get("HOVER")!();
    await hover;
  } finally { globalThis.fetch = original; }
});

test("REST requests share responses, cap concurrency, and respect a global rate-limit pause", async () => {
  const original = globalThis.fetch;
  let active = 0, maximum = 0, calls = 0;
  globalThis.fetch = async () => {
    calls++; active++; maximum = Math.max(maximum, active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    return new Response('{"ok":true}');
  };
  try {
    const url = "https://fapi.binance.com/fapi/v1/klines?symbol=TEST&limit=500";
    const shared = await Promise.all([binanceFetch(url), binanceFetch(url)]);
    assert.equal(calls, 1);
    assert.deepEqual(await shared[0].json(), await shared[1].json());
    await Promise.all(Array.from({ length: 6 }, (_, i) => binanceFetch(`${url}&startTime=${i}`)));
    assert.equal(maximum, 2);
    globalThis.fetch = async () => { calls++; return new Response("limited", { status: 429, headers: { "Retry-After": "120" } }); };
    assert.equal((await binanceFetch(`${url}&startTime=100`)).status, 429);
    const before = calls;
    const blocked = await binanceFetch(`${url}&startTime=101`);
    assert.equal(blocked.status, 429);
    assert.equal(calls, before);
    assert.ok(Number(blocked.headers.get("retry-after")) >= 119);
  } finally { globalThis.fetch = original; }
});
