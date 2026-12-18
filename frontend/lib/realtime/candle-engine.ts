"use client";

import { fetchKlines, type BinanceInterval, type MarketCandleData } from "@/lib/binance";
import {
  getKlineHealth,
  getTradeHealth,
  subscribeKline,
  subscribeTrade,
  type KlineStreamEvent,
  type StreamSource,
  type StreamStatus,
  type TradeStreamEvent
} from "@/lib/realtime/stream-manager";

export type CandleEngineDebug = {
  chartLatencyMs: number;
  currentSource: StreamSource;
  klineAgeMs: number | null;
  renderAgeMs: number;
  symbol: string;
  timeframe: BinanceInterval;
  tradeAgeMs: number | null;
  updatesPerSecond: number;
  wsStatus: StreamStatus;
};

export type CandleEngineUpdate = {
  candles: MarketCandleData[];
  changed: MarketCandleData[];
  debug: CandleEngineDebug;
  source: StreamSource;
};

type CandleEngineListener = (update: CandleEngineUpdate) => void;

/** Legacy engine retained for reference. The active chart uses stream-manager and candle-data. */
export class CandleEngine {
  private candles: MarketCandleData[] = [];
  private debugTimer?: number;
  private frame?: number;
  private lastAppliedAt = 0;
  private lastEventReceivedAt = 0;
  private lastKlineAt = 0;
  private lastRenderedAt = 0;
  private lastTradeAt = 0;
  private listeners = new Set<CandleEngineListener>();
  private pendingPreview?: TradeStreamEvent;
  private source: StreamSource = "kline";
  private unsubscribeKline?: () => void;
  private unsubscribeTrade?: () => void;
  private updateCounter = 0;
  private updatesPerSecond = 0;

  constructor(
    private readonly symbol: string,
    private readonly interval: BinanceInterval
  ) {}

  start(initialCandles: MarketCandleData[]) {
    this.candles = initialCandles;
    this.source = "kline";
    this.unsubscribeKline = subscribeKline(this.symbol, this.interval, (event) => this.applyKline(event));
    this.unsubscribeTrade = subscribeTrade(this.symbol, (event) => this.applyTradePreview(event));
    this.debugTimer = window.setInterval(() => {
      this.updatesPerSecond = this.updateCounter;
      this.updateCounter = 0;
      this.emit([], this.source);
      this.recoverIfStale();
    }, 1000);
  }

  stop() {
    this.unsubscribeKline?.();
    this.unsubscribeTrade?.();
    if (this.debugTimer) {
      window.clearInterval(this.debugTimer);
    }
    if (this.frame) {
      window.cancelAnimationFrame(this.frame);
    }
    this.listeners.clear();
  }

  subscribe(listener: CandleEngineListener): () => void {
    this.listeners.add(listener);
    listener({
      candles: this.candles,
      changed: this.candles,
      debug: this.debug(),
      source: this.source
    });
    return () => this.listeners.delete(listener);
  }

  private applyKline(event: KlineStreamEvent) {
    this.lastKlineAt = event.receiveTime;
    this.lastEventReceivedAt = event.receiveTime;
    this.candles = mergeCandles(this.candles, [event.candle]);
    this.source = "kline";
    this.emit([event.candle], "kline");

    if (event.isClosed) {
      void this.verifyClosedCandle(event.candle);
    }
  }

  private applyTradePreview(event: TradeStreamEvent) {
    this.lastTradeAt = event.receiveTime;
    this.lastEventReceivedAt = event.receiveTime;
    this.pendingPreview = event;
    if (this.frame) {
      return;
    }
    this.frame = window.requestAnimationFrame(() => {
      this.frame = undefined;
      const preview = this.pendingPreview;
      this.pendingPreview = undefined;
      if (!preview) {
        return;
      }
      const next = previewCandle(this.candles, preview.price, this.interval, preview.eventTime);
      if (!next) {
        return;
      }
      this.candles = mergeCandles(this.candles, [next]);
      this.source = "trade-preview";
      this.emit([next], "trade-preview");
    });
  }

  private emit(changed: MarketCandleData[], source: StreamSource) {
    this.lastAppliedAt = Date.now();
    this.updateCounter += changed.length > 0 ? 1 : 0;
    const update: CandleEngineUpdate = {
      candles: this.candles,
      changed,
      debug: this.debug(),
      source
    };
    for (const listener of this.listeners) {
      listener(update);
    }
    this.lastRenderedAt = Date.now();
  }

  private debug(): CandleEngineDebug {
    const now = Date.now();
    const klineHealth = getKlineHealth(this.symbol, this.interval);
    const tradeHealth = getTradeHealth(this.symbol);
    const status = klineHealth.status !== "live" ? klineHealth.status : tradeHealth.status === "reconnecting" ? "reconnecting" : klineHealth.status;
    return {
      chartLatencyMs: this.lastEventReceivedAt > 0 && this.lastAppliedAt > 0 ? Math.max(0, this.lastAppliedAt - this.lastEventReceivedAt) : 0,
      currentSource: this.source,
      klineAgeMs: klineHealth.lastMessageAt > 0 ? now - klineHealth.lastMessageAt : null,
      renderAgeMs: this.lastRenderedAt > 0 ? now - this.lastRenderedAt : 0,
      symbol: this.symbol,
      timeframe: this.interval,
      tradeAgeMs: tradeHealth.lastMessageAt > 0 ? now - tradeHealth.lastMessageAt : null,
      updatesPerSecond: this.updatesPerSecond,
      wsStatus: status
    };
  }

  private async verifyClosedCandle(candle: MarketCandleData) {
    try {
      const candles = await fetchKlines(this.symbol, this.interval, 3);
      const authoritative = candles.find((item) => Number(item.time) === Number(candle.time));
      if (!authoritative) {
        return;
      }
      const current = this.candles.find((item) => Number(item.time) === Number(authoritative.time));
      if (!current || sameCandle(current, authoritative)) {
        return;
      }
      this.candles = mergeCandles(this.candles, [authoritative]);
      this.source = "rest";
      this.emit([authoritative], "rest");
    } catch {
      // REST verification is a recovery aid; realtime kline remains primary.
    }
  }

  private async recoverIfStale() {
    const klineHealth = getKlineHealth(this.symbol, this.interval);
    if (klineHealth.lastMessageAt > 0 && Date.now() - klineHealth.lastMessageAt < 6000) {
      return;
    }
    try {
      const recovery = await fetchKlines(this.symbol, this.interval, 20);
      if (recovery.length === 0) {
        return;
      }
      this.candles = mergeCandles(this.candles, recovery);
      this.source = "rest";
      this.emit(recovery, "rest");
    } catch {
      // Keep the current chart data until websocket recovers.
    }
  }
}

function previewCandle(candles: MarketCandleData[], price: number, interval: BinanceInterval, eventTime: number): MarketCandleData | null {
  if (candles.length === 0 || price <= 0 || !Number.isFinite(price)) {
    return null;
  }

  const candleTime = Math.floor(Math.floor(eventTime / intervalToMs(interval)) * intervalToMs(interval) / 1000) as MarketCandleData["time"];
  const latest = candles[candles.length - 1];

  if (Number(latest.time) > Number(candleTime)) {
    return null;
  }
  if (Number(latest.time) === Number(candleTime)) {
    return {
      ...latest,
      high: Math.max(latest.high, price),
      low: Math.min(latest.low, price),
      close: price,
      volume: latest.volume
    };
  }
  return {
    time: candleTime,
    open: price,
    high: price,
    low: price,
    close: price,
    volume: 0
  };
}

function mergeCandles(current: MarketCandleData[], incoming: MarketCandleData[]): MarketCandleData[] {
  const byTime = new Map<number, MarketCandleData>();
  for (const candle of current) {
    byTime.set(Number(candle.time), candle);
  }
  for (const candle of incoming) {
    byTime.set(Number(candle.time), candle);
  }
  return Array.from(byTime.values()).sort((a, b) => Number(a.time) - Number(b.time));
}

function sameCandle(left: MarketCandleData, right: MarketCandleData): boolean {
  return (
    left.open === right.open &&
    left.high === right.high &&
    left.low === right.low &&
    left.close === right.close &&
    (left.volume ?? 0) === (right.volume ?? 0)
  );
}

function intervalToMs(interval: BinanceInterval): number {
  const table: Record<BinanceInterval, number> = {
    "1m": 60_000,
    "3m": 180_000,
    "5m": 300_000,
    "15m": 900_000,
    "30m": 1_800_000,
    "1h": 3_600_000,
    "2h": 7_200_000,
    "4h": 14_400_000,
    "1d": 86_400_000,
    "1w": 604_800_000
  };
  return table[interval];
}
