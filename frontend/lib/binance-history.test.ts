import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchKlineHistory, getCachedKlineHistory } from "./binance.ts";

test("hover and chart share a request; cancelling hover leaves the active chart subscribed", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  let complete!: (response: Response) => void;
  let requestSignal: AbortSignal | null | undefined;
  globalThis.fetch = async (_url, init) => {
    calls++;
    requestSignal = init?.signal;
    return new Promise(resolve => { complete = resolve; });
  };
  try {
    const hover = new AbortController();
    const chart = new AbortController();
    const preload = fetchKlineHistory("SHAREDUSDT", "1m", { signal: hover.signal, prefetch: true });
    const foreground = fetchKlineHistory("SHAREDUSDT", "1m", { signal: chart.signal });
    await Promise.resolve();
    hover.abort();
    await assert.rejects(preload, { name: "AbortError" });
    assert.equal(requestSignal?.aborted, false);
    complete(Response.json([[60000,"1","2","1","2","4",119999,"6",1,"1","2","0"]]));
    assert.equal((await foreground).length, 1);
    assert.equal(getCachedKlineHistory("SHAREDUSDT", "1m")?.candles[0].close, 2);
    await fetchKlineHistory("SHAREDUSDT", "1m", { signal: chart.signal });
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

test("abandoned chart history is aborted without falling back to a direct exchange request", async () => {
  const original = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = async (input, init) => {
    urls.push(String(input));
    return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason), { once: true }));
  };
  try {
    const abandoned = new AbortController();
    const loading = fetchKlineHistory("ABANDONEDUSDT", "5m", { signal: abandoned.signal });
    await Promise.resolve();
    abandoned.abort();
    await assert.rejects(loading, { name: "AbortError" });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(urls.length, 1);
    assert.equal(getCachedKlineHistory("ABANDONEDUSDT", "5m"), undefined);
  } finally { globalThis.fetch = original; }
});
