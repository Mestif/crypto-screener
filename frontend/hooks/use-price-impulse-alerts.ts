"use client";

import { useEffect, useRef } from "react";
import { subscribeKline } from "@/lib/realtime/stream-manager";
import { notifyAppAlert } from "@/lib/alert-notifications";
import type { MarketSnapshot } from "@/lib/markets";

export type PriceImpulseEvent = {
  id: string;
  symbol: string;
  title?: string;
  startPrice: number;
  endPrice: number;
  changePercent: number;
  direction: "up" | "down";
  detectedAt: number;
};

type MinuteCandleState = {
  bucket: number;
  open: number;
  triggered: boolean;
};

type PricePoint = {
  time: number;
  price: number;
};

type UsePriceImpulseAlertsOptions = {
  snapshots: MarketSnapshot[];
  enabled?: boolean;
  thresholdPercent?: number;
  windowMs?: number;
  onImpulse: (event: PriceImpulseEvent) => void;
};

export function usePriceImpulseAlerts({
  snapshots,
  enabled = true,
  thresholdPercent = 5,
  windowMs = 60_000,
  onImpulse
}: UsePriceImpulseAlertsOptions) {
  const historiesRef = useRef<Map<string, PricePoint[]>>(new Map());
  const lastPriceRef = useRef<Map<string, number>>(new Map());
  const onImpulseRef = useRef(onImpulse);

  useEffect(() => {
    onImpulseRef.current = onImpulse;
  }, [onImpulse]);

  useEffect(() => {
    if (!enabled) {
      historiesRef.current.clear();
      lastPriceRef.current.clear();
      return;
    }
    if (snapshots.length === 0) {
      return;
    }

    const now = Date.now();
    const activeSymbols = new Set<string>();

    for (const snapshot of snapshots) {
      const price = snapshot.price;
      if (!Number.isFinite(price) || price <= 0) {
        continue;
      }

      activeSymbols.add(snapshot.symbol);
      const previousPrice = lastPriceRef.current.get(snapshot.symbol);
      if (previousPrice === price) {
        continue;
      }
      lastPriceRef.current.set(snapshot.symbol, price);

      const history = historiesRef.current.get(snapshot.symbol) ?? [];
      const freshHistory = history.filter((point) => now - point.time <= windowMs);
      const anchor = freshHistory[0] ?? { time: now, price };
      const changePercent = ((price - anchor.price) / anchor.price) * 100;

      freshHistory.push({ time: now, price });

      if (Math.abs(changePercent) >= thresholdPercent) {
        const event: PriceImpulseEvent = {
          id: `${snapshot.symbol}-${now}-${Math.round(price * 1000000)}`,
          symbol: snapshot.symbol,
          startPrice: anchor.price,
          endPrice: price,
          changePercent,
          direction: changePercent >= 0 ? "up" : "down",
          detectedAt: now
        };
        historiesRef.current.set(snapshot.symbol, [{ time: now, price }]);
        onImpulseRef.current(event);
        notifyAppAlert({
          title: "Импульс цены",
          body: `${snapshot.symbol}: ${formatSignedPercent(changePercent)} за 1 минуту`
        });
        continue;
      }

      historiesRef.current.set(snapshot.symbol, freshHistory);
    }

    for (const symbol of historiesRef.current.keys()) {
      if (!activeSymbols.has(symbol)) {
        historiesRef.current.delete(symbol);
        lastPriceRef.current.delete(symbol);
      }
    }
  }, [enabled, snapshots, thresholdPercent, windowMs]);
}

export function useMajorMinuteCandleAlerts({
  enabled = true,
  thresholdPercent = 1,
  onImpulse
}: Pick<UsePriceImpulseAlertsOptions, "snapshots" | "enabled" | "onImpulse"> & { thresholdPercent?: number }) {
  const statesRef = useRef<Map<string, MinuteCandleState>>(new Map());
  const onImpulseRef = useRef(onImpulse);

  useEffect(() => {
    onImpulseRef.current = onImpulse;
  }, [onImpulse]);

  useEffect(() => {
    if (!enabled) { statesRef.current.clear(); return; }
    const stops = ["BTCUSDT", "ETHUSDT"].map(symbol => subscribeKline(symbol, "1m", ({ candle }) => {
      const bucket = Number(candle.time);
      const current = statesRef.current.get(symbol);
      if (current && current.bucket > bucket) return;
      const state = current?.bucket === bucket ? current : { bucket, open: candle.open, triggered: false };
      statesRef.current.set(symbol, state);
      const changePercent = (candle.close - candle.open) / candle.open * 100;
      if (state.triggered || !Number.isFinite(changePercent) || Math.abs(changePercent) < thresholdPercent) return;
      state.triggered = true;
      const event: PriceImpulseEvent = {
        id: `major-1m-${symbol}-${bucket}`, title: "BTC/ETH 1m импульс", symbol,
        startPrice: candle.open, endPrice: candle.close, changePercent,
        direction: changePercent >= 0 ? "up" : "down", detectedAt: Date.now()
      };
      onImpulseRef.current(event);
      notifyAppAlert({ title: event.title!, body: `${symbol}: ${formatSignedPercent(changePercent)} от открытия 1m` });
    }));
    return () => stops.forEach(stop => stop());
  }, [enabled, thresholdPercent]);
}

function formatSignedPercent(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}
