"use client";

import { useSyncExternalStore } from "react";

export type LiveTrade = {
  eventTime: number;
  price: number;
  quantity: number;
  sequence: number;
  source: "ws" | "sse" | "rest";
};

const latestTrades = new Map<string, LiveTrade>();
const listeners = new Map<string, Set<() => void>>();

export function publishLiveTrade(symbol: string, trade: LiveTrade) {
  latestTrades.set(symbol, trade);
  listeners.get(symbol)?.forEach((listener) => listener());
}

export function useLiveTrade(symbol: string): LiveTrade | null {
  return useSyncExternalStore(
    (listener) => subscribe(symbol, listener),
    () => latestTrades.get(symbol) ?? null,
    () => null
  );
}

function subscribe(symbol: string, listener: () => void): () => void {
  const current = listeners.get(symbol) ?? new Set<() => void>();
  current.add(listener);
  listeners.set(symbol, current);
  return () => {
    current.delete(listener);
    if (current.size === 0) {
      listeners.delete(symbol);
    }
  };
}
