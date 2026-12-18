"use client";

import type { BinanceInterval, MarketCandleData } from "@/lib/binance";

export type StreamSource = "kline" | "trade-preview" | "rest";
export type StreamStatus = "connecting" | "live" | "reconnecting" | "stale" | "closed";

export type KlineStreamEvent = {
  candle: MarketCandleData;
  eventTime: number;
  isClosed: boolean;
  receiveTime: number;
};

export type TradeStreamEvent = {
  id?: number;
  isBuyerMaker?: boolean;
  eventTime: number;
  price: number;
  quantity: number;
  receiveTime: number;
};

export type StreamHealth = {
  lastMessageAt: number;
  messagesPerSecond: number;
  status: StreamStatus;
};

type KlineListener = (event: KlineStreamEvent) => void;
type TradeListener = (event: TradeStreamEvent) => void;

type KlinePayload = {
  e: "kline";
  E: number;
  k: {
    t: number;
    o: string;
    h: string;
    l: string;
    c: string;
    v: string;
    x: boolean;
  };
};

type AggTradePayload = {
  a: number;
  m: boolean;
  e: "aggTrade";
  E: number;
  p: string;
  q: string;
  T: number;
};

type StreamEntry<TListener> = {
  eventSource?: EventSource;
  fallbackTimer?: number;
  health: StreamHealth;
  listeners: Set<TListener>;
  openedAt: number;
  reconnectAttempt: number;
  reconnectTimer?: number;
  socket?: WebSocket;
  staleTimer?: number;
  tickCount: number;
  lastSequence?: number;
  lastKline?: KlineStreamEvent;
  recover?: () => void;
  tickTimer?: number;
};

const klineStreams = new Map<string, StreamEntry<KlineListener>>();
const tradeStreams = new Map<string, StreamEntry<TradeListener>>();
const recentKlines = new Map<string, KlineStreamEvent>();

export function subscribeKline(symbol: string, interval: BinanceInterval, listener: KlineListener): () => void {
  const key = `${symbol}:${interval}`;
  const entry = getOrCreateKlineEntry(key, symbol, interval);
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
    if (entry.listeners.size === 0) {
      if (entry.lastKline) {
        recentKlines.delete(key);
        recentKlines.set(key, entry.lastKline);
        if (recentKlines.size > 48) recentKlines.delete(recentKlines.keys().next().value!);
      }
      closeEntry(entry);
      klineStreams.delete(key);
    }
  };
}

export function subscribeTrade(symbol: string, listener: TradeListener): () => void {
  const key = symbol;
  const entry = getOrCreateTradeEntry(key, symbol);
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
    if (entry.listeners.size === 0) {
      closeEntry(entry);
      tradeStreams.delete(key);
    }
  };
}

export function getKlineHealth(symbol: string, interval: BinanceInterval): StreamHealth {
  return klineStreams.get(`${symbol}:${interval}`)?.health ?? defaultHealth();
}

export function getRecentKline(symbol: string, interval: BinanceInterval): KlineStreamEvent | undefined {
  const key = `${symbol}:${interval}`;
  const last = klineStreams.get(key)?.lastKline ?? recentKlines.get(key);
  return last && Date.now() - last.receiveTime <= 3000 ? last : undefined;
}

export function getTradeHealth(symbol: string): StreamHealth {
  return tradeStreams.get(symbol)?.health ?? defaultHealth();
}

function getOrCreateKlineEntry(key: string, symbol: string, interval: BinanceInterval): StreamEntry<KlineListener> {
  const existing = klineStreams.get(key);
  if (existing) {
    return existing;
  }

  const entry = createEntry<KlineListener>();
  klineStreams.set(key, entry);
  entry.recover = () => connectKlineFallback(entry, symbol, interval);
  connectKline(entry, symbol, interval);
  startCounters(entry);
  return entry;
}

function getOrCreateTradeEntry(key: string, symbol: string): StreamEntry<TradeListener> {
  const existing = tradeStreams.get(key);
  if (existing) {
    return existing;
  }

  const entry = createEntry<TradeListener>();
  tradeStreams.set(key, entry);
  entry.recover = () => connectTradeFallback(entry, symbol);
  connectTrade(entry, symbol);
  startCounters(entry);
  return entry;
}

function connectKline(entry: StreamEntry<KlineListener>, symbol: string, interval: BinanceInterval) {
  if (entry.socket && entry.socket.readyState !== WebSocket.CLOSED) {
    return;
  }

  entry.health.status = entry.health.lastMessageAt > 0 ? "reconnecting" : "connecting";
  entry.openedAt = Date.now();
  const socket = new WebSocket(`wss://fstream.binance.com/market/ws/${symbol.toLowerCase()}@kline_${interval}`);
  entry.socket = socket;
  entry.fallbackTimer = window.setTimeout(() => {
    if (entry.listeners.size > 0 && entry.health.lastMessageAt === 0) {
      connectKlineFallback(entry, symbol, interval);
    }
  }, 5000);

  socket.onopen = () => {
    entry.health.status = "connecting";
  };
  socket.onmessage = (message) => {
    const event = parseKlineMessage(message.data);
    if (!event) {
      return;
    }
    const sequence = "id" in event && typeof event.id === "number" ? event.id : event.eventTime;
    if (entry.lastSequence !== undefined && sequence < entry.lastSequence) return;
    if ("id" in event && sequence === entry.lastSequence) return;
    entry.lastSequence = sequence;
    entry.lastKline = event;
    noteMessage(entry, event.receiveTime);
    entry.eventSource?.close();
    entry.eventSource = undefined;
    for (const listener of entry.listeners) {
      try { listener(event); } catch (error) { console.error("Stream subscriber failed", error); }
    }
  };
  socket.onerror = () => socket.close();
  socket.onclose = () => {
    entry.socket = undefined;
    if (entry.listeners.size > 0) {
      scheduleReconnect(entry, () => connectKline(entry, symbol, interval));
      connectKlineFallback(entry, symbol, interval);
    }
  };
}

function connectTrade(entry: StreamEntry<TradeListener>, symbol: string) {
  if (entry.socket && entry.socket.readyState !== WebSocket.CLOSED) {
    return;
  }

  entry.health.status = entry.health.lastMessageAt > 0 ? "reconnecting" : "connecting";
  entry.openedAt = Date.now();
  const socket = new WebSocket(`wss://fstream.binance.com/market/ws/${symbol.toLowerCase()}@aggTrade`);
  entry.socket = socket;
  entry.fallbackTimer = window.setTimeout(() => {
    if (entry.listeners.size > 0 && entry.health.lastMessageAt === 0) {
      connectTradeFallback(entry, symbol);
    }
  }, 5000);

  socket.onopen = () => {
    entry.health.status = "connecting";
  };
  socket.onmessage = (message) => {
    const event = parseTradeMessage(message.data);
    if (!event) {
      return;
    }
    const sequence = "id" in event && typeof event.id === "number" ? event.id : event.eventTime;
    if (entry.lastSequence !== undefined && sequence < entry.lastSequence) return;
    if ("id" in event && sequence === entry.lastSequence) return;
    entry.lastSequence = sequence;
    noteMessage(entry, event.receiveTime);
    entry.eventSource?.close();
    entry.eventSource = undefined;
    for (const listener of entry.listeners) {
      try { listener(event); } catch (error) { console.error("Stream subscriber failed", error); }
    }
  };
  socket.onerror = () => socket.close();
  socket.onclose = () => {
    entry.socket = undefined;
    if (entry.listeners.size > 0) {
      scheduleReconnect(entry, () => connectTrade(entry, symbol));
      connectTradeFallback(entry, symbol);
    }
  };
}

function connectKlineFallback(entry: StreamEntry<KlineListener>, symbol: string, interval: BinanceInterval) {
  if (entry.eventSource || entry.listeners.size === 0) {
    return;
  }
  entry.eventSource = new EventSource(`/api/binance/chart-stream?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}`);
  entry.eventSource.onmessage = (message) => {
    const event = parseKlineMessage(message.data);
    if (!event) {
      return;
    }
    const sequence = "id" in event && typeof event.id === "number" ? event.id : event.eventTime;
    if (entry.lastSequence !== undefined && sequence < entry.lastSequence) return;
    if ("id" in event && sequence === entry.lastSequence) return;
    entry.lastSequence = sequence;
    entry.lastKline = event;
    noteMessage(entry, event.receiveTime);
    for (const listener of entry.listeners) {
      try { listener(event); } catch (error) { console.error("Stream subscriber failed", error); }
    }
  };
  entry.eventSource.onerror = () => {
    entry.eventSource?.close();
    entry.eventSource = undefined;
  };
}

function connectTradeFallback(entry: StreamEntry<TradeListener>, symbol: string) {
  if (entry.eventSource || entry.listeners.size === 0) {
    return;
  }
  entry.eventSource = new EventSource(`/api/binance/trade-stream?symbol=${encodeURIComponent(symbol)}`);
  entry.eventSource.onmessage = (message) => {
    const event = parseTradeMessage(message.data);
    if (!event) {
      return;
    }
    const sequence = "id" in event && typeof event.id === "number" ? event.id : event.eventTime;
    if (entry.lastSequence !== undefined && sequence < entry.lastSequence) return;
    if ("id" in event && sequence === entry.lastSequence) return;
    entry.lastSequence = sequence;
    noteMessage(entry, event.receiveTime);
    for (const listener of entry.listeners) {
      try { listener(event); } catch (error) { console.error("Stream subscriber failed", error); }
    }
  };
  entry.eventSource.onerror = () => {
    entry.eventSource?.close();
    entry.eventSource = undefined;
  };
}

function createEntry<TListener>(): StreamEntry<TListener> {
  return {
    health: defaultHealth(),
    listeners: new Set<TListener>(),
    openedAt: Date.now(),
    reconnectAttempt: 0,
    tickCount: 0
  };
}

function defaultHealth(): StreamHealth {
  return {
    lastMessageAt: 0,
    messagesPerSecond: 0,
    status: "connecting"
  };
}

function noteMessage<TListener>(entry: StreamEntry<TListener>, receiveTime: number) {
  entry.health.lastMessageAt = receiveTime;
  entry.reconnectAttempt = 0;
  entry.health.status = "live";
  entry.tickCount += 1;
}

function startCounters<TListener>(entry: StreamEntry<TListener>) {
  entry.tickTimer = window.setInterval(() => {
    entry.health.messagesPerSecond = entry.tickCount;
    entry.tickCount = 0;
  }, 1000);
  entry.staleTimer = window.setInterval(() => {
    const now = Date.now();
    const hasNoFirstMessage = entry.health.lastMessageAt === 0 && now - entry.openedAt > 2500;
    const hasStaleMessages = entry.health.lastMessageAt > 0 && now - entry.health.lastMessageAt > 5000;
    if ((hasNoFirstMessage || hasStaleMessages) && entry.health.status !== "reconnecting") {
      entry.health.status = "stale";
      if (now - (entry.health.lastMessageAt || entry.openedAt) > 15_000) entry.recover?.();
    }
  }, 1000);
}

function scheduleReconnect<TListener>(entry: StreamEntry<TListener>, connect: () => void) {
  entry.health.status = "reconnecting";
  entry.reconnectAttempt += 1;
  if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
  const delay = Math.min(30_000, 500 * 2 ** Math.min(6, entry.reconnectAttempt)) + Math.random() * 500;
  entry.reconnectTimer = window.setTimeout(connect, delay);
}

function closeEntry<TListener>(entry: StreamEntry<TListener>) {
  entry.health.status = "closed";
  if (entry.reconnectTimer) {
    window.clearTimeout(entry.reconnectTimer);
  }
  if (entry.fallbackTimer) {
    window.clearTimeout(entry.fallbackTimer);
  }
  if (entry.tickTimer) {
    window.clearInterval(entry.tickTimer);
  }
  if (entry.staleTimer) {
    window.clearInterval(entry.staleTimer);
  }
  entry.socket?.close();
  entry.eventSource?.close();
  entry.listeners.clear();
}

export function parseKlineMessage(raw: unknown): KlineStreamEvent | null {
  try {
    const payload = unwrapCombinedPayload<KlinePayload>(JSON.parse(String(raw)));
    if (payload.e !== "kline" || !payload.k) {
      return null;
    }
    const values = [payload.k.o, payload.k.h, payload.k.l, payload.k.c].map(Number);
    if (!values.every(value => Number.isFinite(value) && value > 0) || !Number.isFinite(Number(payload.k.t)) || Number(payload.k.t) <= 0 || !Number.isFinite(Number(payload.k.v)) || Number(payload.k.v) < 0 || Number(payload.k.h) < Math.max(...values) || Number(payload.k.l) > Math.min(...values)) return null;
    return {
      candle: {
        time: Math.floor(Number(payload.k.t) / 1000) as MarketCandleData["time"],
        open: numberValue(payload.k.o),
        high: numberValue(payload.k.h),
        low: numberValue(payload.k.l),
        close: numberValue(payload.k.c),
        volume: numberValue(payload.k.v)
      },
      eventTime: Number(payload.E) || Date.now(),
      isClosed: Boolean(payload.k.x),
      receiveTime: Date.now()
    };
  } catch {
    return null;
  }
}

export function parseTradeMessage(raw: unknown): TradeStreamEvent | null {
  try {
    const payload = unwrapCombinedPayload<AggTradePayload>(JSON.parse(String(raw)));
    const price = numberValue(payload.p);
    const eventTime = Number(payload.T || payload.E);
    if (payload.e !== "aggTrade" || price <= 0 || !Number.isFinite(eventTime)) {
      return null;
    }
    return {
      id: Number(payload.a),
      isBuyerMaker: Boolean(payload.m),
      eventTime,
      price,
      quantity: numberValue(payload.q),
      receiveTime: Date.now()
    };
  } catch {
    return null;
  }
}

function unwrapCombinedPayload<T>(payload: unknown): Partial<T> {
  if (payload && typeof payload === "object" && "data" in payload) {
    return (payload as { data?: Partial<T> }).data ?? {};
  }
  return (payload as Partial<T>) ?? {};
}

function numberValue(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
