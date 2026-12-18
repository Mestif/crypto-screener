import { binanceFetch, binanceResponseHeaders } from "@/lib/server/binance-request";
import { NextRequest, NextResponse } from "next/server";

const allowedIntervals = new Set(["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d", "1w"]);

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const symbol = sanitizeSymbol(searchParams.get("symbol") ?? "BTCUSDT");
  const interval = searchParams.get("interval") ?? "1m";
  const limit = clampLimit(Number(searchParams.get("limit") ?? 300));
  const startTime = searchParams.get("startTime");
  const endTime = searchParams.get("endTime");

  if (!allowedIntervals.has(interval)) {
    return NextResponse.json({ error: "unsupported interval" }, { status: 400 });
  }

  const upstream = new URL("https://fapi.binance.com/fapi/v1/klines");
  upstream.searchParams.set("symbol", symbol);
  upstream.searchParams.set("interval", interval);
  upstream.searchParams.set("limit", String(limit));
  if (startTime) {
    upstream.searchParams.set("startTime", startTime);
  }
  if (endTime) {
    upstream.searchParams.set("endTime", endTime);
  }

  const recent = !startTime && !endTime && limit === 500;
  let response: Response;
  try {
    response = await binanceFetch(upstream, {
      cache: "no-store",
      queuePriority: recent && request.headers.get("X-Chart-Prefetch") !== "1" ? 0 : limit > 500 || !startTime ? 2 : 1,
      signal: request.signal
    });
  } catch (error) {
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    throw error;
  }

  if (!response.ok) {
    return NextResponse.json({ error: "binance klines request failed" }, { status: response.status, headers: binanceResponseHeaders(response) });
  }

  const payload = (await response.json()) as unknown;
  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

function sanitizeSymbol(symbol: string): string {
  return symbol.replace(/[^A-Z0-9]/g, "").slice(0, 30) || "BTCUSDT";
}

function clampLimit(value: number): number {
  if (!Number.isFinite(value)) {
    return 300;
  }
  return Math.min(1500, Math.max(50, Math.trunc(value)));
}
