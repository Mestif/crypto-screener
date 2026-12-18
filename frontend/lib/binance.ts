import type { CandlestickData, UTCTimestamp } from "lightweight-charts";
import type { MarketSnapshot } from "@/lib/markets";
import { shareRequest } from "./shared-request.ts";

export type BinanceInterval = "1m" | "3m" | "5m" | "15m" | "30m" | "1h" | "2h" | "4h" | "1d" | "1w";
export type HistoryDepth = "standard" | "deep";
export type MarketCandleData = CandlestickData<UTCTimestamp> & {
  volume?: number;
};

type BinanceTicker = {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  quoteVolume: string;
  count: number;
  highPrice: string;
  lowPrice: string;
};

type BinanceKline = [
  number,
  string,
  string,
  string,
  string,
  string,
  number,
  string,
  number,
  string,
  string,
  string
];

export async function fetchRealTickers(): Promise<MarketSnapshot[]> {
  const tickers = await fetchJsonWithFallback<BinanceTicker[]>("/api/binance/tickers", "https://fapi.binance.com/fapi/v1/ticker/24hr");
  const now = new Date().toISOString();

  const snapshots = tickers
    .filter((ticker) => /^[A-Z0-9]+USDT$/.test(ticker.symbol))
    .map((ticker) => {
      const price = number(ticker.lastPrice);
      const natr = 0;
      const change24h = number(ticker.priceChangePercent);
      const volume24h = number(ticker.quoteVolume);
      const tradeCount = number(ticker.count);
      const trendScore = clampScore(50 + change24h * 6);
      const momentumScore = clampScore(50 + change24h * 8);
      const scalpScore = clampScore((natr > 1.5 ? 24 : 8) + (volume24h > 50_000_000 ? 24 : 8) + momentumScore * 0.45);

      return {
        exchange: "binance_futures",
        symbol: ticker.symbol,
        price,
        change24h,
        volume24h,
        tradeCount,
        relativeVolume: 1,
        volumeSpike: false,
        natr,
        spread: 0,
        funding: 0,
        openInterest: 0,
        openInterestChange: 0,
        liquidationVolume: 0,
        longLiquidations: 0,
        shortLiquidations: 0,
        delta: 0,
        cvd: 0,
        vwapDistance: 0,
        ema20: 0,
        ema50: 0,
        ema200: 0,
        rsi: 0,
        macd: 0,
        adx: 0,
        bollingerWidth: 0,
        volatility: natr,
        trendScore,
        momentumScore,
        scalpScore,
        customScore: scalpScore,
        updatedAt: now
      };
    })
    .sort((a, b) => b.volume24h - a.volume24h);

  return snapshots;
}

export async function fetchKlines(
  symbol: string,
  interval: BinanceInterval,
  limit = 300,
  range?: { startTime?: number; endTime?: number },
  request?: { signal?: AbortSignal; prefetch?: boolean }
): Promise<MarketCandleData[]> {
  const params = new URLSearchParams({
    symbol,
    interval,
    limit: String(limit)
  });
  if (range?.startTime) {
    params.set("startTime", String(range.startTime));
  }
  if (range?.endTime) {
    params.set("endTime", String(range.endTime));
  }
  const direct = new URL("https://fapi.binance.com/fapi/v1/klines");
  direct.search = params.toString();
  const klines = await fetchJsonWithFallback<BinanceKline[]>(`/api/binance/klines?${params.toString()}`, direct.toString(), request);
  return klines.map((kline) => ({
    time: Math.floor(kline[0] / 1000) as UTCTimestamp,
    open: number(kline[1]), high: number(kline[2]), low: number(kline[3]), close: number(kline[4]), volume: number(kline[5])
  }));
}

type RecentHistory = { candles: MarketCandleData[]; receivedAt: number; expiresAt: number };
const recentHistory = new Map<string, RecentHistory>();
const pendingHistory = new Map<string, ReturnType<typeof shareRequest<MarketCandleData[]>>>();

export function getCachedKlineHistory(symbol: string, interval: BinanceInterval): RecentHistory | undefined {
  const key = `${symbol}:${interval}`;
  const cached = recentHistory.get(key);
  if (cached) {
    recentHistory.delete(key);
    recentHistory.set(key, cached);
  }
  return cached;
}

export async function fetchKlineHistory(
  symbol: string,
  interval: BinanceInterval,
  options: { signal: AbortSignal; prefetch?: boolean }
): Promise<MarketCandleData[]> {
  options.signal.throwIfAborted();
  const key = `${symbol}:${interval}`;
  const cached = getCachedKlineHistory(symbol, interval);
  if (cached && cached.expiresAt > Date.now()) return cached.candles;
  let request = pendingHistory.get(key);
  if (!request || request.signal.aborted) {
    const pending = shareRequest(signal => fetchKlines(symbol, interval, 500, undefined, { signal, prefetch: options.prefetch }).then(candles => {
      if (!signal.aborted && candles.length) {
        recentHistory.delete(key);
        const receivedAt = Date.now();
        recentHistory.set(key, { candles, receivedAt, expiresAt: receivedAt + 120_000 });
        if (recentHistory.size > 48) recentHistory.delete(recentHistory.keys().next().value!);
      }
      return candles;
    }).finally(() => {
      if (pendingHistory.get(key) === pending) pendingHistory.delete(key);
    }));
    pendingHistory.set(key, pending);
    request = pending;
  }
  return request.wait(options.signal);
}

export function calculateNatr(candles: MarketCandleData[], period = 14, currentPrice?: number): number {
  if (candles.length < period + 1) {
    return 0;
  }

  let trueRangeSum = 0;
  const start = candles.length - period;
  for (let index = start; index < candles.length; index += 1) {
    const current = candles[index];
    const previous = candles[index - 1];
    trueRangeSum += Math.max(current.high - current.low, Math.abs(current.high - previous.close), Math.abs(current.low - previous.close));
  }

  const atr = trueRangeSum / period;

  const close = currentPrice ?? candles[candles.length - 1]?.close ?? 0;
  if (close <= 0) {
    return 0;
  }

  return (atr / close) * 100;
}

const natrCache = new Map<string, { atr: number; close: number; expiresAt: number }>();
const natrPromiseCache = new Map<string, Promise<{ atr: number; close: number }>>();

export async function fetchNatr514(symbol: string, currentPrice?: number): Promise<number> {
  const cacheKey = symbol;
  const cached = natrCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return normalizeAtr(cached.atr, currentPrice ?? cached.close);
  }
  const pending = natrPromiseCache.get(cacheKey);
  if (pending) {
    return pending.then((value) => normalizeAtr(value.atr, currentPrice ?? value.close));
  }

  const chartHistory = getCachedKlineHistory(symbol, "5m");
  const recent = chartHistory && chartHistory.candles.length >= 15 && chartHistory.expiresAt - Date.now() > 90_000 ? chartHistory.candles : undefined;
  const promise = (recent ? Promise.resolve(recent) : fetchKlines(symbol, "5m", 16))
    .then((candles) => {
      const atr = calculateAtrSma(candles, 14);
      const close = candles[candles.length - 1]?.close ?? 0;
      natrCache.set(cacheKey, {
        atr,
        close,
        expiresAt: Date.now() + 30_000,
      });
      return { atr, close };
    })
    .finally(() => {
      natrPromiseCache.delete(cacheKey);
    });
  natrPromiseCache.set(cacheKey, promise);
  return promise.then((value) => normalizeAtr(value.atr, currentPrice ?? value.close));
}

function calculateAtrSma(candles: MarketCandleData[], period: number): number {
  if (candles.length < period + 1) {
    return 0;
  }

  let trueRangeSum = 0;
  const start = candles.length - period;
  for (let index = start; index < candles.length; index += 1) {
    const current = candles[index];
    const previous = candles[index - 1];
    trueRangeSum += Math.max(current.high - current.low, Math.abs(current.high - previous.close), Math.abs(current.low - previous.close));
  }
  return trueRangeSum / period;
}

function normalizeAtr(atr: number, price: number): number {
  if (!Number.isFinite(atr) || !Number.isFinite(price) || atr <= 0 || price <= 0) {
    return 0;
  }
  return (atr / price) * 100;
}

let restPausedUntil = 0;
class BinanceHttpError extends Error {}

async function fetchJsonWithFallback<T>(localUrl: string, directUrl: string, request?: { signal?: AbortSignal; prefetch?: boolean }): Promise<T> {
  const timeout = (ms: number) => request?.signal ? AbortSignal.any([request.signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);
  try {
    request?.signal?.throwIfAborted();
    if (Date.now() < restPausedUntil) throw new Error("Binance REST paused; waiting for rate limit reset");
    const local = await fetch(localUrl, { cache: "no-store", signal: timeout(20_000), headers: request?.prefetch ? { "X-Chart-Prefetch": "1" } : undefined });
    if (local.ok) return (await local.json()) as T;
    if (local.status === 429 || local.status === 418) {
      restPausedUntil = Date.now() + Math.max(60, Number(local.headers.get("retry-after")) || 60) * 1000;
    }
    throw new BinanceHttpError(`Binance request failed: ${local.status}`);
  } catch (error) {
    if (request?.signal?.aborted || request?.prefetch || error instanceof BinanceHttpError || Date.now() < restPausedUntil) throw error;
    // Only a transport failure can use the direct path; HTTP errors are authoritative.
  }

  const direct = await fetch(directUrl, { cache: "no-store", signal: timeout(15_000) });
  if (!direct.ok) {
    if (direct.status === 429 || direct.status === 418) restPausedUntil = Date.now() + Math.max(direct.status === 418 ? 120 : 60, Number(direct.headers.get("retry-after")) || 60) * 1000;
    throw new BinanceHttpError(`Binance request failed: ${direct.status}`);
  }
  return (await direct.json()) as T;
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}
