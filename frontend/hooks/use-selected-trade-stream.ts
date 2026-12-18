"use client";

import { useEffect, useRef } from "react";
import { publishLiveTrade, type LiveTrade } from "@/store/live-trade-store";
import { useMarketStore } from "@/store/market-store";

type AggTradeMessage = {
  e: "aggTrade";
  p: string;
  q: string;
  T: number;
};

export function useSelectedTradeStream(symbol: string | null) {
  const sequenceRef = useRef(0);

  useEffect(() => {
    if (!symbol) {
      return undefined;
    }

    let closed = false;
    let socket: WebSocket | undefined;
    let fallbackStream: EventSource | undefined;
    let fallbackStartTimer: number | undefined;
    let priceFallbackBusy = false;
    let reconnectTimer: number | undefined;
    let lastStoreUpdate = 0;
    let lastMessageAt = 0;
    let messageCount = 0;
    const updateSymbolPrice = useMarketStore.getState().updateSymbolPrice;
    debugTrade("effect:start", { symbol });

    const applyMessage = (raw: unknown, source: LiveTrade["source"]) => {
      const message = parseAggTrade(raw);
      if (closed || !message) {
        return;
      }
      lastMessageAt = Date.now();
      messageCount += 1;
      if (messageCount <= 5 || messageCount % 100 === 0 || source === "rest") {
        debugTrade("message", { ageMs: Date.now() - message.eventTime, count: messageCount, price: message.price, source, symbol });
      }
      const trade = {
        ...message,
        sequence: (sequenceRef.current += 1),
        source
      };
      publishLiveTrade(symbol, trade);

      if (message.eventTime - lastStoreUpdate >= 100) {
        lastStoreUpdate = message.eventTime;
        updateSymbolPrice(symbol, message.price);
      }
    };

    const closeFallbackStream = () => {
      fallbackStream?.close();
      fallbackStream = undefined;
    };

    const connectFallbackStream = () => {
      if (closed || fallbackStream) {
        return;
      }
      debugTrade("sse:open", { symbol, url: `/api/binance/trade-stream?symbol=${symbol}` });
      fallbackStream = new EventSource(`/api/binance/trade-stream?symbol=${encodeURIComponent(symbol)}`);
      fallbackStream.onmessage = (event) => applyMessage(event.data, "sse");
      fallbackStream.onerror = () => {
        debugTrade("sse:error", { symbol });
        fallbackStream?.close();
        fallbackStream = undefined;
        if (!closed) {
          fallbackStartTimer = window.setTimeout(connectFallbackStream, 1000);
        }
      };
    };

    const connectDirectStream = () => {
      if (closed || socket) {
        return;
      }
      debugTrade("ws:open", { symbol, url: `wss://fstream.binance.com/market/ws/${symbol.toLowerCase()}@aggTrade` });
      socket = new WebSocket(`wss://fstream.binance.com/market/ws/${symbol.toLowerCase()}@aggTrade`);
      socket.onmessage = (event) => {
        applyMessage(event.data, "ws");
        closeFallbackStream();
      };
      socket.onclose = () => {
        debugTrade("ws:close", { symbol });
        socket = undefined;
        if (!closed) {
          reconnectTimer = window.setTimeout(connectDirectStream, 500);
          connectFallbackStream();
        }
      };
      socket.onerror = () => {
        debugTrade("ws:error", { symbol });
        connectFallbackStream();
        socket?.close();
      };
    };

    const fetchPriceFallback = () => {
      if (closed || priceFallbackBusy || (lastMessageAt > 0 && Date.now() - lastMessageAt < 5000)) {
        return;
      }
      debugTrade("rest:fallback", { lastMessageAgeMs: lastMessageAt ? Date.now() - lastMessageAt : null, symbol });
      priceFallbackBusy = true;
      fetch(`/api/binance/price?symbol=${encodeURIComponent(symbol)}`, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((payload: unknown) => {
          if (closed || !payload || typeof payload !== "object") {
            return;
          }
          const candidate = payload as { price?: unknown; time?: unknown };
          const price = Number(candidate.price);
          const eventTime = Number(candidate.time) || Date.now();
          if (!Number.isFinite(price) || price <= 0) {
            return;
          }
          const trade = {
            eventTime,
            price,
            quantity: 0,
            sequence: (sequenceRef.current += 1),
            source: "rest" as const
          };
          publishLiveTrade(symbol, trade);
          updateSymbolPrice(symbol, price);
        })
        .catch(() => undefined)
        .finally(() => {
          priceFallbackBusy = false;
        });
    };

    connectDirectStream();
    fallbackStartTimer = window.setTimeout(() => {
      if (!closed && (!socket || socket.readyState === WebSocket.CLOSED || Date.now() - lastMessageAt > 5000)) {
        connectFallbackStream();
      }
    }, 5000);
    const healthTimer = window.setInterval(() => {
      if (closed) {
        return;
      }
      if (!socket || socket.readyState === WebSocket.CLOSED || (lastMessageAt > 0 && Date.now() - lastMessageAt > 5000)) {
        connectFallbackStream();
      }
      fetchPriceFallback();
      if (!socket || socket.readyState === WebSocket.CLOSED) {
        connectDirectStream();
      }
    }, 1000);

    return () => {
      closed = true;
      debugTrade("effect:cleanup", { count: messageCount, symbol });
      if (fallbackStartTimer) {
        window.clearTimeout(fallbackStartTimer);
      }
      if (healthTimer) {
        window.clearInterval(healthTimer);
      }
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
      }
      closeFallbackStream();
      socket?.close();
    };
  }, [symbol]);
}

function debugTrade(event: string, payload: Record<string, unknown>) {
  console.debug(`[trade-stream] ${event}`, payload);
}

function parseAggTrade(raw: unknown): Omit<LiveTrade, "sequence" | "source"> | null {
  try {
    const payload = JSON.parse(String(raw)) as Partial<AggTradeMessage>;
    const price = Number(payload.p);
    const quantity = Number(payload.q);
    const eventTime = Number(payload.T);
    return Number.isFinite(price) && price > 0 && Number.isFinite(eventTime) && eventTime > 0
      ? {
          eventTime,
          price,
          quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 0
        }
      : null;
  } catch {
    return null;
  }
}
