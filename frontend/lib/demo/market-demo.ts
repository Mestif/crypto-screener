import type { MarketSnapshot } from "@/lib/markets";
import type { LineData, UTCTimestamp } from "lightweight-charts";

const symbols = [
  "BTCUSDT",
  "ETHUSDT",
  "SOLUSDT",
  "BNBUSDT",
  "XRPUSDT",
  "DOGEUSDT",
  "ADAUSDT",
  "AVAXUSDT",
  "LINKUSDT",
  "TONUSDT",
  "SUIUSDT",
  "NEARUSDT",
  "ARBUSDT",
  "OPUSDT",
  "APTUSDT",
  "INJUSDT",
  "SEIUSDT",
  "WIFUSDT",
  "PEPEUSDT",
  "1000SHIBUSDT"
];

const basePrices: Record<string, number> = {
  BTCUSDT: 106000,
  ETHUSDT: 3400,
  SOLUSDT: 142,
  BNBUSDT: 650,
  XRPUSDT: 2.18,
  DOGEUSDT: 0.17,
  ADAUSDT: 0.55,
  AVAXUSDT: 21,
  LINKUSDT: 14,
  TONUSDT: 3.1,
  SUIUSDT: 2.9,
  NEARUSDT: 2.3,
  ARBUSDT: 0.32,
  OPUSDT: 0.64,
  APTUSDT: 4.8,
  INJUSDT: 12.5,
  SEIUSDT: 0.21,
  WIFUSDT: 0.82,
  PEPEUSDT: 0.000009,
  "1000SHIBUSDT": 0.012
};

export function createDemoSnapshots(seed = Date.now()): MarketSnapshot[] {
  return symbols.map((symbol, index) => {
    const wave = Math.sin(seed / 9000 + index);
    const fastWave = Math.cos(seed / 3500 + index * 1.7);
    const price = basePrices[symbol] * (1 + wave * 0.012 + fastWave * 0.004);
    const change24h = wave * 7.5 + fastWave * 1.2;
    const relativeVolume = 0.6 + Math.abs(fastWave) * 3.2;
    const natr = 0.35 + Math.abs(wave) * 3.4;
    const delta = fastWave * 1200000;
    const trendScore = clampScore(50 + wave * 45);
    const momentumScore = clampScore(50 + fastWave * 45);
    const scalpScore = clampScore(
      18 +
        (relativeVolume > 2 ? 18 : 0) +
        (natr > 1.5 ? 12 : 0) +
        (change24h > 2 ? 18 : 0) +
        (delta > 0 ? 14 : 0) +
        trendScore * 0.25
    );

    return {
      exchange: "binance_futures",
      symbol,
      price,
      change24h,
      volume24h: 5_000_000 + Math.abs(wave) * 160_000_000 + index * 1_750_000,
      tradeCount: Math.round(18_000 + Math.abs(fastWave) * 950_000 + index * 12_500),
      relativeVolume,
      volumeSpike: relativeVolume >= 2.4,
      natr,
      spread: 0.005 + Math.abs(fastWave) * 0.045,
      funding: wave * 0.018,
      openInterest: 25_000_000 + Math.abs(fastWave) * 260_000_000,
      openInterestChange: fastWave * 9,
      liquidationVolume: Math.max(0, fastWave) * 8_000_000,
      longLiquidations: Math.max(0, -wave) * 3_000_000,
      shortLiquidations: Math.max(0, wave) * 3_000_000,
      delta,
      cvd: delta * 8 + wave * 3_000_000,
      vwapDistance: wave * 2.6,
      ema20: price * (1 - fastWave * 0.004),
      ema50: price * (1 - wave * 0.007),
      ema200: price * (1 - wave * 0.016),
      rsi: clamp(50 + wave * 34, 5, 95),
      macd: fastWave * 2.4,
      adx: clamp(18 + Math.abs(wave) * 42, 8, 70),
      bollingerWidth: 1.2 + Math.abs(fastWave) * 7,
      volatility: natr * 1.35,
      trendScore,
      momentumScore,
      scalpScore,
      customScore: clampScore(scalpScore + fastWave * 10),
      updatedAt: new Date(seed).toISOString()
    };
  });
}

export function createDemoSeries(symbol: string, points = 160): LineData<UTCTimestamp>[] {
  const base = basePrices[symbol] ?? 100;
  const now = Math.floor(Date.now() / 1000);

  return Array.from({ length: points }).map((_, index) => {
    const time = now - (points - index) * 60;
    const wave = Math.sin(index / 10) * 0.012 + Math.cos(index / 23) * 0.018;
    return {
      time: time as UTCTimestamp,
      value: base * (1 + wave + index * 0.00035)
    };
  });
}

function clampScore(value: number): number {
  return Math.round(clamp(value, 0, 100));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
