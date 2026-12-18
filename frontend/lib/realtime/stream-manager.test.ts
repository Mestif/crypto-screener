import { test } from "node:test";
import assert from "node:assert/strict";
import { getRecentKline, parseKlineMessage, parseTradeMessage, subscribeKline, subscribeTrade } from "./stream-manager.ts";
test("kline parser retains authoritative close and rejects malformed OHLCV", () => {
  const payload = { e: "kline", E: 100000, k: { t: 60000, o: "10", h: "12", l: "8", c: "11", v: "25", x: true } };
  const event = parseKlineMessage(JSON.stringify(payload));
  assert.equal(event?.isClosed, true);
  assert.equal(event?.eventTime, 100000);
  assert.deepEqual(event?.candle, { time: 60, open: 10, high: 12, low: 8, close: 11, volume: 25 });
  assert.equal(parseKlineMessage(JSON.stringify({ ...payload, k: { ...payload.k, h: "9" } })), null);
  assert.equal(parseKlineMessage(JSON.stringify({ ...payload, k: { ...payload.k, v: "NaN" } })), null);
});
test("trade parser retains trade identity and aggressor side", () => {
  const event = parseTradeMessage(JSON.stringify({ e: "aggTrade", a: 123, p: "12", q: "2", m: true, T: 70000 }));
  assert.equal(event?.id, 123);
  assert.equal(event?.isBuyerMaker, true);
  assert.equal(parseTradeMessage('{"e":"aggTrade","p":"NaN","T":70000}'), null);
});

test("subscriptions are shared, trades deduplicated, and the last consumer releases all timers", () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalSocket = Object.getOwnPropertyDescriptor(globalThis, "WebSocket");
  const timers = new Set<number>();
  let timerId = 0;
  const createTimer = () => { timers.add(++timerId); return timerId; };
  class Socket {
    static CLOSED = 3;
    static instances: Socket[] = [];
    readyState = 1;
    onmessage?: (event: { data: string }) => void;
    onclose?: () => void;
    url: string;
    constructor(url: string) { this.url = url; Socket.instances.push(this); }
    close() { this.readyState = Socket.CLOSED; this.onclose?.(); }
  }
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    setTimeout: createTimer, setInterval: createTimer,
    clearTimeout: (id: number) => timers.delete(id), clearInterval: (id: number) => timers.delete(id)
  } });
  Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: Socket });
  const stops: (() => void)[] = [];
  try {
    let first = 0, second = 0;
    stops.push(subscribeTrade("BTCUSDT", () => first++));
    stops.push(subscribeTrade("BTCUSDT", () => second++));
    stops.push(subscribeKline("BTCUSDT", "1m", () => undefined));
    stops.push(subscribeKline("BTCUSDT", "1m", () => undefined));
    stops.push(subscribeKline("BTCUSDT", "5m", () => undefined));
    assert.equal(Socket.instances.length, 3);
    const trade = Socket.instances[0];
    const message = { data: JSON.stringify({ e: "aggTrade", a: 123, p: "12", q: "2", T: 70000 }) };
    trade.onmessage?.(message);
    trade.onmessage?.(message);
    assert.deepEqual([first, second], [1, 1]);
    stops.shift()!();
    assert.equal(trade.readyState, 1);
    stops.shift()!();
    assert.equal(trade.readyState, Socket.CLOSED);
    const kline = Socket.instances[1];
    kline.onmessage?.({ data: JSON.stringify({ e: "kline", E: 100000, k: { t: 60000, o: "10", h: "12", l: "8", c: "11", v: "25", x: false } }) });
    assert.equal(getRecentKline("BTCUSDT", "1m")?.candle.close, 11);
    assert.equal(getRecentKline("BTCUSDT", "5m"), undefined);
    assert.equal(getRecentKline("ETHUSDT", "1m"), undefined);
  } finally {
    stops.forEach(stop => stop());
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (originalSocket) Object.defineProperty(globalThis, "WebSocket", originalSocket);
    else Reflect.deleteProperty(globalThis, "WebSocket");
  }
  assert.equal(timers.size, 0);
  assert.ok(Socket.instances.every(socket => socket.readyState === Socket.CLOSED));
  const retained = getRecentKline("BTCUSDT", "1m");
  assert.equal(retained?.candle.close, 11);
  const clock = Date.now;
  try {
    Date.now = () => retained!.receiveTime + 3001;
    assert.equal(getRecentKline("BTCUSDT", "1m"), undefined);
  } finally { Date.now = clock; }
});
