import { apiBaseUrl } from "@/lib/api";

export type MarketSymbol = {
  exchange: "binance_futures";
  name: string;
  pair: string;
  contractType: string;
  status: string;
  base: string;
  quote: string;
  marginAsset: string;
  pricePrecision: number;
  quantityPrecision: number;
  active: boolean;
};

export type MarketSymbolsResponse = {
  exchange: "binance_futures";
  count: number;
  symbols: MarketSymbol[];
};

export type MarketSnapshot = {
  exchange: string;
  symbol: string;
  price: number;
  change24h: number;
  volume24h: number;
  tradeCount: number;
  relativeVolume: number;
  volumeSpike: boolean;
  natr: number;
  spread: number;
  funding: number;
  openInterest: number;
  openInterestChange: number;
  liquidationVolume: number;
  longLiquidations: number;
  shortLiquidations: number;
  delta: number;
  cvd: number;
  vwapDistance: number;
  ema20: number;
  ema50: number;
  ema200: number;
  rsi: number;
  macd: number;
  adx: number;
  bollingerWidth: number;
  volatility: number;
  trendScore: number;
  momentumScore: number;
  scalpScore: number;
  customScore: number;
  updatedAt: string;
};

export type MarketSnapshotsResponse = {
  count: number;
  snapshots: MarketSnapshot[];
};

export type MarketSocketMessage =
  | {
      type: "snapshot_batch";
      count: number;
      snapshots: MarketSnapshot[];
    }
  | {
      type: "error";
      error: string;
    };

export async function getMarketSymbols(): Promise<MarketSymbolsResponse> {
  const response = await fetch(`${apiBaseUrl}/api/v1/markets/symbols`, {
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`market symbols request failed: ${response.status}`);
  }

  return response.json();
}

export async function getMarketSnapshots(): Promise<MarketSnapshotsResponse> {
  const response = await fetch(`${apiBaseUrl}/api/v1/markets/snapshots`, {
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`market snapshots request failed: ${response.status}`);
  }

  return response.json();
}

export function marketWebSocketUrl(): string {
  const url = new URL(apiBaseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/ws/v1/markets";
  url.search = "";
  return url.toString();
}
