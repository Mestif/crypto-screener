import { NextRequest, NextResponse } from "next/server";
import { binanceFetch } from "@/lib/server/binance-request";
import { getAssetInfo, type ExchangeAsset } from "@/lib/server/asset-info";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const symbol = (request.nextUrl.searchParams.get("symbol") ?? "").toUpperCase();
  if (!/^[A-Z0-9]{2,30}$/.test(symbol)) return NextResponse.json({ error: "Invalid symbol" }, { status: 400 });
  try {
    const response = await binanceFetch("https://fapi.binance.com/fapi/v1/exchangeInfo");
    if (!response.ok) return NextResponse.json({ error: "Параметры Binance временно недоступны" }, { status: response.status });
    const payload = await response.json() as { symbols: ExchangeAsset[] };
    const exchange = payload.symbols.find(item => item.symbol === symbol);
    if (!exchange) return NextResponse.json({ error: "Инструмент не найден в Binance Futures" }, { status: 404 });
    return NextResponse.json(await getAssetInfo(exchange, request.nextUrl.searchParams.get("refresh") === "1"), { headers: { "Cache-Control": "private, max-age=300" } });
  } catch {
    return NextResponse.json({ error: "Не удалось загрузить описание актива" }, { status: 503 });
  }
}
