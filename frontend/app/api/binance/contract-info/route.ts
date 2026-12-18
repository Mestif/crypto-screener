import { NextRequest, NextResponse } from "next/server";
import { binanceFetch } from "@/lib/server/binance-request";

type FundingInfo = { symbol: string; fundingIntervalHours: number; adjustedFundingRateCap: string; adjustedFundingRateFloor: string };
type Schedule = { updateTime: number; marketSchedules: Record<string, { sessions: Array<{ startTime: number; endTime: number; type: string }> }> };
const cache = new Map<string, { expires: number; value: unknown }>();
const pending = new Map<string, Promise<unknown>>();

async function load<T>(path: string): Promise<T | null> {
  const cached = cache.get(path);
  if (cached && cached.expires > Date.now()) return cached.value as T | null;
  const waiting = pending.get(path);
  if (waiting) return waiting as Promise<T | null>;
  const request = binanceFetch(`https://fapi.binance.com${path}`).then(async response => response.ok ? await response.json() : null).catch(() => null).then(value => {
    cache.set(path, { value, expires: Date.now() + (value ? 900_000 : 60_000) });
    return value;
  }).finally(() => pending.delete(path));
  pending.set(path, request);
  return request as Promise<T | null>;
}

export async function GET(request: NextRequest) {
  const symbol = (request.nextUrl.searchParams.get("symbol") ?? "").toUpperCase();
  if (!/^[A-Z0-9]{2,30}$/.test(symbol)) return NextResponse.json({ error: "Invalid symbol" }, { status: 400 });
  const response = await binanceFetch("https://fapi.binance.com/fapi/v1/exchangeInfo");
  if (!response.ok) return NextResponse.json({ error: "Binance unavailable" }, { status: response.status });
  const exchangeInfo = await response.json() as { symbols: Array<{ symbol: string; underlyingType?: string; contractType: string }> };
  const exchange = exchangeInfo.symbols.find(item => item.symbol === symbol);
  if (!exchange) return NextResponse.json({ error: "Symbol not found" }, { status: 404 });
  const [funding, schedule] = await Promise.all([
    load<FundingInfo[]>("/fapi/v1/fundingInfo"),
    exchange.contractType === "TRADIFI_PERPETUAL" ? load<Schedule>("/fapi/v1/tradingSchedule") : Promise.resolve(null)
  ]);
  return NextResponse.json({
    symbol, funding: Array.isArray(funding) ? funding.find(item => item.symbol === symbol) ?? null : null,
    sessions: schedule?.marketSchedules?.[exchange.underlyingType ?? ""]?.sessions ?? [],
    scheduleUpdatedAt: schedule?.updateTime ?? null, updatedAt: Date.now()
  }, { headers: { "Cache-Control": "private, max-age=300" } });
}
