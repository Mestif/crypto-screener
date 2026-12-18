import { NextResponse } from "next/server";
import { binanceFetch, binanceResponseHeaders } from "@/lib/server/binance-request";
export async function GET() {
  const response = await binanceFetch("https://fapi.binance.com/fapi/v1/exchangeInfo");
  return new NextResponse(await response.text(), { status: response.status, headers: { ...binanceResponseHeaders(response), "Content-Type": "application/json" } });
}
