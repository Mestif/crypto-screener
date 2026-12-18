import { coinGlassBase } from "@/lib/coinglass";
import { getCoinGlassSnapshot } from "@/lib/server/coinglass";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const symbol = new URL(request.url).searchParams.get("symbol") ?? "";
  if (!coinGlassBase(symbol)) return Response.json({ status: "not-covered" }, { status: 400 });
  return Response.json(await getCoinGlassSnapshot(symbol), { headers: { "Cache-Control": "no-store" } });
}
