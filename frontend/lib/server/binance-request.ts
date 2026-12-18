import { shareRequest } from "../shared-request.ts";

type BinanceRequestInit = RequestInit & { next?: { revalidate?: number }; queuePriority?: 0 | 1 | 2 };
type QueueItem = { run: () => void; priority: number };
const queue: QueueItem[] = [];
let active = 0;
let background = 0;
let pausedUntil = 0;
let usedWeight = 0;
const cached = new Map<string, { until: number; response: Response }>();
const pending = new Map<string, { request: ReturnType<typeof shareRequest<Response>>; rank: { priority: number } }>();

export async function binanceFetch(input: string | URL, init?: BinanceRequestInit): Promise<Response> {
  const url = new URL(input);
  init?.signal?.throwIfAborted();
  if (url.hostname !== "fapi.binance.com") return fetch(input, init);
  if (Date.now() < pausedUntil) return limitedResponse();
  const key = url.toString();
  const hit = cached.get(key);
  if (hit && hit.until > Date.now()) return hit.response.clone();
  const priority = init?.queuePriority ?? 1;
  const waiting = pending.get(key);
  if (waiting && !waiting.request.signal.aborted) {
    waiting.rank.priority = Math.min(waiting.rank.priority, priority);
    drain();
    return (await waiting.request.wait(init?.signal ?? undefined)).clone();
  }
  const rank = { priority };
  const request = shareRequest(signal => requestBinance(url, init, signal, rank).then(stable => {
    if (stable.ok && !signal.aborted) {
      for (const [entry, value] of cached) if (value.until <= Date.now()) cached.delete(entry);
      if (cached.size >= 96) cached.delete(cached.keys().next().value!);
      const ttl = url.pathname.includes("exchangeInfo") ? 600_000 : url.pathname.includes("openInterest") ? 8_000 : 1000;
      cached.set(key, { until: Date.now() + ttl, response: stable });
    }
    return stable;
  }).finally(() => { if (pending.get(key)?.request === request) pending.delete(key); }));
  pending.set(key, { request, rank });
  return (await request.wait(init?.signal ?? undefined)).clone();
}

function drain() {
  while (active < 2 && queue.length) {
    queue.sort((a, b) => a.priority - b.priority);
    // Leave one slot available for chart history while background work is running.
    const next = queue.findIndex(item => item.priority < 2 || background === 0);
    if (next < 0) return;
    queue.splice(next, 1)[0].run();
  }
}

function limitedResponse() {
  return new Response(JSON.stringify({ error: "Binance REST recovery paused" }), {
    status: 429,
    headers: { "Content-Type": "application/json", "Retry-After": String(Math.max(1, Math.ceil((pausedUntil - Date.now()) / 1000))) }
  });
}

async function requestBinance(url: URL, init: BinanceRequestInit | undefined, requestSignal: AbortSignal, rank: { priority: number }): Promise<Response> {
  if (Date.now() < pausedUntil) return limitedResponse();
  return new Promise<Response>((resolve, reject) => {
    const stop = () => {
      const index = queue.indexOf(item);
      if (index >= 0) queue.splice(index, 1);
      reject(requestSignal.reason);
    };
    const item: QueueItem = { get priority() { return rank.priority; }, run: () => {
      requestSignal.removeEventListener("abort", stop);
      if (Date.now() < pausedUntil) { resolve(limitedResponse()); return; }
      active++;
      const isBackground = item.priority === 2;
      if (isBackground) background++;
      const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(15_000)]);
      fetch(url, { ...init, signal }).then(async response => {
        usedWeight = Number(response.headers.get("x-mbx-used-weight-1m")) || usedWeight;
        if (response.status === 429 || response.status === 418) {
          const retry = response.headers.get("retry-after");
          const seconds = Number(retry);
          const delay = retry && !Number.isFinite(seconds) ? Date.parse(retry) - Date.now() : seconds * 1000;
          pausedUntil = Date.now() + Math.max(response.status === 418 ? 120_000 : 60_000, Number.isFinite(delay) ? delay : 0);
        }
        // The shared request needs a separately readable response for each caller.
        resolve(new Response(await response.arrayBuffer(), { status: response.status, headers: response.headers }));
      }).catch(reject).finally(() => { active--; if (isBackground) background--; drain(); });
    } };
    if (requestSignal.aborted) { stop(); return; }
    queue.push(item);
    requestSignal.addEventListener("abort", stop, { once: true });
    drain();
  });
}

export function binanceResponseHeaders(response: Response) {
  return {
    "Cache-Control": "no-store",
    "Retry-After": response.headers.get("retry-after") ?? "0",
    "X-MBX-USED-WEIGHT-1M": response.headers.get("x-mbx-used-weight-1m") ?? String(usedWeight)
  };
}
