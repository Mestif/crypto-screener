import type { AssetInfo } from "./server/asset-info";

export type SymbolInfo = {
  symbol: string;
  ticker: {
    lastPrice: string;
    priceChange: string;
    priceChangePercent: string;
    quoteVolume: string;
    volume: string;
    highPrice: string;
    lowPrice: string;
    openPrice: string;
    weightedAvgPrice: string;
    count: number;
  } | null;
  premium: {
    markPrice: string;
    indexPrice: string;
    estimatedSettlePrice: string;
    lastFundingRate: string;
    nextFundingTime: number;
    time: number;
  } | null;
  openInterest: {
    openInterest: string;
    time: number;
  } | null;
  openInterestHistory: Array<{
    sumOpenInterest: string;
    sumOpenInterestValue: string;
    timestamp: number;
  }>;
  depth: {
    bids: [string, string][];
    asks: [string, string][];
  } | null;
  trades: Array<{
    a: number;
    p: string;
    q: string;
    T: number;
    m: boolean;
  }>;
  exchange: {
    baseAsset: string;
    quoteAsset: string;
    marginAsset: string;
    contractType: string;
    underlyingType?: string;
    underlyingSubType?: string[];
    onboardDate?: number;
    status: string;
    pricePrecision: number;
    quantityPrecision: number;
    filters: Array<Record<string, string>>;
  } | null;
  assetSummary: AssetInfo | null;
  updatedAt: number;
};


export type ContractInfo = {
  symbol: string;
  funding: { fundingIntervalHours: number; adjustedFundingRateCap: string; adjustedFundingRateFloor: string } | null;
  sessions: Array<{ startTime: number; endTime: number; type: string }>;
  scheduleUpdatedAt: number | null;
  updatedAt: number;
};

export function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === "string" && !value.trim() || typeof value === "boolean") return null;
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatValue(value: number | null | undefined, digits = 6, compact = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits, notation: compact ? "compact" : "standard" }).format(value);
}

export function formatChange(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

export function percentBetween(value: number | null, base: number | null): number | null {
  return value !== null && base !== null && base > 0 ? (value - base) / base * 100 : null;
}

export function oiChange(points: SymbolInfo["openInterestHistory"], time: number, windowMs: number): number | null {
  const latest = points.at(-1);
  const previous = [...points].reverse().find(point => point.timestamp <= time - windowMs);
  if (!latest || !previous || time - previous.timestamp > windowMs + 60_000 || time - latest.timestamp > 120_000) return null;
  return percentBetween(nullableNumber(latest.sumOpenInterest), nullableNumber(previous.sumOpenInterest));
}

export function currentSession(sessions: ContractInfo["sessions"], now: number) {
  const current = sessions.find(session => session.startTime <= now && session.endTime > now);
  const next = sessions.find(session => session.startTime > now);
  return { current, next };
}

export function countdown(timestamp: number | null | undefined, now: number): string {
  if (!timestamp || timestamp <= now) return "—";
  const seconds = Math.floor((timestamp - now) / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(value => String(value).padStart(2, "0")).join(":");
}
