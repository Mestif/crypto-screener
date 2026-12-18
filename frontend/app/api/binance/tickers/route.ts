import { binanceFetch, binanceResponseHeaders } from "@/lib/server/binance-request";
import { NextResponse } from "next/server";

export async function GET() {
  const response = await binanceFetch("https://fapi.binance.com/fapi/v1/ticker/24hr", {
    cache: "no-store"
  });

  if (!response.ok) {
    return NextResponse.json({ error: "binance tickers request failed" }, { status: response.status, headers: binanceResponseHeaders(response) });
  }

  const payload = (await response.json()) as unknown;
  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store"
    }
  });
}
