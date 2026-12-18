"use client";

import { useEffect } from "react";
import { fetchNatr514, fetchRealTickers } from "@/lib/binance";
import { useMarketStore } from "@/store/market-store";

type BinanceTickerStream = {
  s: string;
  c: string;
  P: string;
  q: string;
  n?: number;
};

export function useMarketStream() {
  const setConnectionState = useMarketStore((state) => state.setConnectionState);
  const setSnapshots = useMarketStore((state) => state.setSnapshots);
  const setError = useMarketStore((state) => state.setError);
  const setDemoMode = useMarketStore((state) => state.setDemoMode);

  useEffect(() => {
    let closed = false;
    let tickerSocket: WebSocket | undefined;
    let tickerEventSource: EventSource | undefined;
    let reconnectTimer: number | undefined;
    let activeNatrWorkers = 0;
    let lastTickerMessageAt = 0;
    let lastDirectMessageAt = 0;
    const startedAt = Date.now();
    let tickerMessageCount = 0;
    const natrQueue = new Set<string>();
    const natrWorkerLimit = 2;
    debugMarket("effect:start", {});

    const hydrate = async () => {
      setConnectionState("connecting");
      setDemoMode(false);
      try {
        const snapshots = await fetchRealTickers();
        if (closed) {
          return;
        }
        setSnapshots(snapshots);
        setError(null);
        enqueueNatr(selectNatrRefreshSymbols(snapshots));
      } catch (error) {
        if (!closed) {
          setConnectionState("error");
          setError(error instanceof Error ? error.message : "Binance initial REST request failed");
        }
      }
    };

    const connectTickerStream = () => {
      if (closed || tickerSocket) {
        return;
      }
      debugMarket("ticker:ws:open", { url: "wss://fstream.binance.com/market/ws/!ticker@arr" });
      tickerSocket = new WebSocket("wss://fstream.binance.com/market/ws/!ticker@arr");
      tickerSocket.onopen = () => {
        debugMarket("ticker:ws:connected", {});
        setError(null);
      };
      tickerSocket.onmessage = (event) => {
        const updates = parseTickerStream(event.data);
        if (closed || updates.length === 0) {
          return;
        }
        lastTickerMessageAt = Date.now();
        lastDirectMessageAt = lastTickerMessageAt;
        tickerEventSource?.close();
        tickerEventSource = undefined;
        setConnectionState("connected");
        tickerMessageCount += 1;
        if (tickerMessageCount <= 5 || tickerMessageCount % 30 === 0) {
          debugMarket("ticker:message", { count: tickerMessageCount, updates: updates.length });
        }
        applyTickerUpdates(updates);
      };
      tickerSocket.onclose = () => {
        debugMarket("ticker:ws:close", {});
        tickerSocket = undefined;
        if (!closed) {
          reconnectTimer = window.setTimeout(connectTickerStream, 1000);
        }
      };
      tickerSocket.onerror = () => {
        debugMarket("ticker:ws:error", {});
        tickerSocket?.close();
      };
    };

    const connectTickerEventSource = () => {
      if (closed || tickerEventSource || Date.now() - (lastDirectMessageAt || startedAt) <= 15_000) {
        return;
      }
      debugMarket("ticker:sse:open", {});
      tickerEventSource = new EventSource("/api/binance/ticker-stream");
      tickerEventSource.onmessage = (event) => {
        const updates = parseTickerStream(event.data);
        if (closed || updates.length === 0) {
          return;
        }
        lastTickerMessageAt = Date.now();
        setConnectionState("connected");
        tickerMessageCount += 1;
        if (tickerMessageCount <= 5 || tickerMessageCount % 30 === 0) {
          debugMarket("ticker:sse:message", { count: tickerMessageCount, updates: updates.length });
        }
        applyTickerUpdates(updates);
      };
      tickerEventSource.onerror = () => {
        debugMarket("ticker:sse:error", {});
        tickerEventSource?.close();
        tickerEventSource = undefined;
        if (!closed) {
          window.setTimeout(connectTickerEventSource, 1000);
        }
      };
    };

    const enqueueNatr = (symbols: string[]) => {
      for (const symbol of symbols) {
        natrQueue.add(symbol);
      }
      debugMarket("natr:enqueue", { queueSize: natrQueue.size, symbols: symbols.length });
      runNatrQueue();
    };

    const runNatrQueue = () => {
      if (closed) {
        return;
      }
      while (activeNatrWorkers < natrWorkerLimit && natrQueue.size > 0) {
        const symbol = natrQueue.values().next().value as string | undefined;
        if (!symbol) {
          return;
        }
        natrQueue.delete(symbol);
        activeNatrWorkers += 1;
        const currentPrice = useMarketStore.getState().snapshots.find((snapshot) => snapshot.symbol === symbol)?.price;
        void fetchNatr514(symbol, currentPrice)
          .then((natr) => {
            if (closed || !Number.isFinite(natr) || natr <= 0) {
              return;
            }
            useMarketStore.getState().updateSnapshots((snapshots) =>
              snapshots.map((snapshot) => (snapshot.symbol === symbol ? { ...snapshot, natr, volatility: natr } : snapshot))
            );
          })
          .catch(() => undefined)
          .finally(() => {
            activeNatrWorkers = Math.max(0, activeNatrWorkers - 1);
            window.setTimeout(runNatrQueue, 250);
          });
      }
    };

    const restFallbackPatch = async () => {
      if (lastTickerMessageAt > 0 && Date.now() - lastTickerMessageAt < 30_000) {
        return;
      }
      try {
        debugMarket("ticker:rest:fallback", { lastTickerAgeMs: lastTickerMessageAt ? Date.now() - lastTickerMessageAt : null });
        const snapshots = await fetchRealTickers();
        if (!closed && snapshots.length > 0) {
          setSnapshots(mergeSnapshotPatch(useMarketStore.getState().snapshots, snapshots));
          setConnectionState("disconnected");
          setError(null);
        }
      } catch {
        if (!closed) {
          setConnectionState("error");
          setError("Binance stream and REST fallback unavailable");
        }
      }
    };

    void hydrate();
    connectTickerStream();
    const restFallbackTimer = setInterval(restFallbackPatch, 10_000);
    const natrRefreshTimer = setInterval(() => {
      enqueueNatr(selectNatrRefreshSymbols(useMarketStore.getState().snapshots));
    }, 30_000);
    const healthTimer = setInterval(() => {
      if (closed) {
        return;
      }
      if (Date.now() - (lastDirectMessageAt || startedAt) > 15_000) {
        connectTickerEventSource();
      }
      if (Date.now() - (lastTickerMessageAt || startedAt) > 15_000) setConnectionState("disconnected");
      if (!tickerSocket || tickerSocket.readyState === WebSocket.CLOSED) {
        connectTickerStream();
      }
    }, 1000);

    return () => {
      closed = true;
      debugMarket("effect:cleanup", { tickerMessageCount });
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
      }
      if (healthTimer) {
        clearInterval(healthTimer);
      }
      if (restFallbackTimer) {
        clearInterval(restFallbackTimer);
      }
      if (natrRefreshTimer) {
        clearInterval(natrRefreshTimer);
      }
      tickerEventSource?.close();
      tickerSocket?.close();
    };
  }, [setConnectionState, setDemoMode, setError, setSnapshots]);
}

function debugMarket(event: string, payload: Record<string, unknown>) {
  if (typeof window !== "undefined" && window.localStorage.getItem("screener.debug") === "1") console.debug(`[market-stream] ${event}`, payload);
}

function parseTickerStream(raw: unknown): BinanceTickerStream[] {
  try {
    const payload = JSON.parse(String(raw)) as unknown;
    return Array.isArray(payload) ? payload.filter(isTicker) : [];
  } catch {
    return [];
  }
}

function isTicker(value: unknown): value is BinanceTickerStream {
  const candidate = value as Partial<BinanceTickerStream>;
  return (
    typeof candidate.s === "string" &&
    typeof candidate.c === "string" &&
    typeof candidate.P === "string" &&
    typeof candidate.q === "string"
  );
}

function applyTickerUpdates(updates: BinanceTickerStream[]) {
  const bySymbol = new Map(updates.map((ticker) => [ticker.s, ticker]));
  const now = new Date().toISOString();
  useMarketStore.getState().updateSnapshots((snapshots) =>
    snapshots.map((snapshot) => {
      const update = bySymbol.get(snapshot.symbol);
      if (!update) {
        return snapshot;
      }
      const change24h = number(update.P);
      const volume24h = number(update.q);
      const tradeCount = update.n !== undefined ? number(update.n) : snapshot.tradeCount;
      const momentumScore = clampScore(50 + change24h * 8);
      const scalpScore = clampScore((snapshot.natr > 1.5 ? 24 : 8) + (volume24h > 50_000_000 ? 24 : 8) + momentumScore * 0.45);
      return {
        ...snapshot,
        price: number(update.c),
        change24h,
        volume24h,
        tradeCount,
        momentumScore,
        scalpScore,
        customScore: scalpScore,
        updatedAt: now
      };
    })
  );
}

let natrRotation = 0;
function selectNatrRefreshSymbols(snapshots: ReturnType<typeof useMarketStore.getState>["snapshots"]): string[] {
  let minVolume = 0;
  let selected = "";
  try { const saved = JSON.parse(localStorage.getItem("screener.workspace.layout.v1") ?? "{}"); minVolume = Number(saved.minVolume) || 0; selected = saved.selectedSymbol ?? ""; } catch {}
  const eligible = snapshots.filter(snapshot => snapshot.volume24h >= minVolume).sort((a, b) => b.volume24h - a.volume24h);
  if (!eligible.length) return [];
  const rotated = [...eligible.slice(natrRotation), ...eligible.slice(0, natrRotation)];
  natrRotation = (natrRotation + 90) % eligible.length;
  return [...new Set([selected, ...rotated.slice(0, 90).map(snapshot => snapshot.symbol)].filter(Boolean))];
}

function mergeSnapshotPatch(current: ReturnType<typeof useMarketStore.getState>["snapshots"], incoming: ReturnType<typeof useMarketStore.getState>["snapshots"]) {
  const bySymbol = new Map(incoming.map((snapshot) => [snapshot.symbol, snapshot]));
  return current.map((snapshot) => {
    const patch = bySymbol.get(snapshot.symbol);
    if (!patch) {
      return snapshot;
    }
    const natr = patch.natr > 0 ? patch.natr : snapshot.natr;
    return {
      ...snapshot,
      ...patch,
      natr,
      volatility: natr > 0 ? natr : snapshot.volatility
    };
  });
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}
