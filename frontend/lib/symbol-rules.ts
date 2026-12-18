let pending: Promise<Map<string, number>> | undefined;
let expiresAt = 0;
const ticks = new Map<string, number>();
export function symbolTickSize(symbol: string) { return ticks.get(symbol); }
export async function loadSymbolRules() {
  if (pending && expiresAt > Date.now()) return pending;
  expiresAt = Date.now() + 600_000;
  pending = fetch("/api/binance/exchange-info").then(async response => {
    if (!response.ok) throw Error(`Symbol rules: ${response.status}`);
    const payload = await response.json() as { symbols: { symbol: string; filters: { filterType: string; tickSize?: string }[] }[] };
    for (const item of payload.symbols) {
      const tick = Number(item.filters.find(filter => filter.filterType === "PRICE_FILTER")?.tickSize);
      if (tick > 0) ticks.set(item.symbol, tick);
    }
    return ticks;
  }).catch(error => { expiresAt = 0; pending = undefined; throw error; });
  return pending;
}
