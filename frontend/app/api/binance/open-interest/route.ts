import { binanceFetch, binanceResponseHeaders } from "@/lib/server/binance-request";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type BinanceOpenInterest = {
  symbol: string;
  openInterest: string;
  time: number;
};

export async function GET(request: NextRequest) {
  const symbol = sanitizeSymbol(request.nextUrl.searchParams.get("symbol") ?? "BTCUSDT");
  const response = await binanceFetch(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${symbol}`, {
    cache: "no-store"
  });

  if (!response.ok) {
    return NextResponse.json({ error: `Binance open interest request failed: ${response.status}` }, { status: response.status, headers: binanceResponseHeaders(response) });
  }

  const payload = (await response.json()) as BinanceOpenInterest;
  return NextResponse.json({
    openInterest: payload.openInterest,
    symbol: payload.symbol,
    time: payload.time ?? Date.now()
  });
}

function sanitizeSymbol(symbol: string): string {
  return symbol.replace(/[^A-Z0-9]/g, "").slice(0, 30) || "BTCUSDT";
}
