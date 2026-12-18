import { binanceFetch } from "@/lib/server/binance-request";
import { NextRequest, NextResponse } from "next/server";
import { fallbackAssetInfo } from "@/lib/server/asset-info";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type BinanceTicker = {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  priceChange: string;
  quoteVolume: string;
  volume: string;
  highPrice: string;
  lowPrice: string;
  openPrice: string;
  weightedAvgPrice: string;
  count: number;
};

type BinancePremium = {
  symbol: string;
  markPrice: string;
  indexPrice: string;
  estimatedSettlePrice: string;
  lastFundingRate: string;
  nextFundingTime: number;
  time: number;
};

type BinanceOpenInterest = {
  symbol: string;
  openInterest: string;
  time: number;
};

type BinanceDepth = {
  lastUpdateId: number;
  bids: [string, string][];
  asks: [string, string][];
  E?: number;
  T?: number;
};

type BinanceAggTrade = {
  a: number;
  p: string;
  q: string;
  T: number;
  m: boolean;
};

type BinanceOpenInterestHistory = {
  symbol: string;
  sumOpenInterest: string;
  sumOpenInterestValue: string;
  timestamp: number;
};

type BinanceExchangeInfo = {
  symbols: Array<{
    symbol: string;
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
  }>;
};

export async function GET(request: NextRequest) {
  const symbol = sanitizeSymbol(request.nextUrl.searchParams.get("symbol") ?? "BTCUSDT");
  const includeOrderFlow = request.nextUrl.searchParams.get("orderFlow") === "1";

  const [ticker, premium, openInterest, openInterestHistory, depth, trades, exchangeInfo] = await Promise.allSettled([
    fetchBinance<BinanceTicker>(`/fapi/v1/ticker/24hr?symbol=${symbol}`),
    fetchBinance<BinancePremium>(`/fapi/v1/premiumIndex?symbol=${symbol}`),
    fetchBinance<BinanceOpenInterest>(`/fapi/v1/openInterest?symbol=${symbol}`),
    fetchBinance<BinanceOpenInterestHistory[]>(`/futures/data/openInterestHist?symbol=${symbol}&period=5m&limit=96`, 60),
    includeOrderFlow ? fetchBinance<BinanceDepth>(`/fapi/v1/depth?symbol=${symbol}&limit=20`) : Promise.resolve(null),
    includeOrderFlow ? fetchBinance<BinanceAggTrade[]>(`/fapi/v1/aggTrades?symbol=${symbol}&limit=24`) : Promise.resolve([]),
    fetchBinance<BinanceExchangeInfo>("/fapi/v1/exchangeInfo", 600)
  ]);

  const exchangeSymbol = unwrap(exchangeInfo)?.symbols.find((item) => item.symbol === symbol) ?? null;

  return NextResponse.json(
    {
      symbol,
      ticker: unwrap(ticker),
      premium: unwrap(premium),
      openInterest: unwrap(openInterest),
      openInterestHistory: unwrap(openInterestHistory) ?? [],
      depth: unwrap(depth),
      trades: unwrap(trades) ?? [],
      exchange: exchangeSymbol,
      assetSummary: exchangeSymbol ? fallbackAssetInfo(exchangeSymbol) : null,
      updatedAt: Date.now()
    },
    {
      headers: {
        "Cache-Control": "no-store"
      }
    }
  );
}

async function fetchBinance<T>(path: string, revalidateSeconds?: number): Promise<T> {
  const response = await binanceFetch(`https://fapi.binance.com${path}`, {
    cache: revalidateSeconds ? "force-cache" : "no-store",
    next: revalidateSeconds ? { revalidate: revalidateSeconds } : undefined
  });
  if (!response.ok) {
    throw new Error(`Binance request failed: ${response.status}`);
  }
  return (await response.json()) as T;
}

function unwrap<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === "fulfilled" ? result.value : null;
}

function sanitizeSymbol(symbol: string): string {
  return symbol.replace(/[^A-Z0-9]/g, "").slice(0, 30) || "BTCUSDT";
}
