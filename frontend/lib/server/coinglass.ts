import { coinGlassBase, type CoinGlassMarket, type CoinGlassResult, type CoinGlassSnapshot } from "../coinglass.ts";
import { nullableNumber } from "../ticker-details.ts";

const endpoint = "https://open-api-v4.coinglass.com/api/futures/pairs-markets";
const freshFor = 60_000;
const staleFor = 15 * 60_000;
const retryDelay = 15_000;
const cacheSize = 80;
const maxConcurrent = 4;

function parseMarkets(raw: unknown[]) {
  const markets = new Map<string, CoinGlassMarket>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const exchange = typeof row.exchange_name === "string" ? row.exchange_name.trim() : "";
    const instrument = typeof row.instrument_id === "string" ? row.instrument_id.trim() : "";
    const pair = typeof row.symbol === "string" ? row.symbol.trim() : "";
    if (!exchange || !instrument || !pair) continue;
    const id = JSON.stringify([exchange.toLowerCase(), instrument]);
    if (markets.has(id)) continue;
    markets.set(id, {
      id, exchange, instrument, pair,
      price: nullableNumber(row.current_price),
      index: nullableNumber(row.index_price),
      priceChange: nullableNumber(row.price_change_percent_24h),
      volume: nullableNumber(row.volume_usd),
      volumeChange: nullableNumber(row.volume_usd_change_percent_24h),
      buyVolume: nullableNumber(row.long_volume_usd),
      sellVolume: nullableNumber(row.short_volume_usd),
      buyCount: nullableNumber(row.long_volume_quantity),
      sellCount: nullableNumber(row.short_volume_quantity),
      openInterest: nullableNumber(row.open_interest_usd),
      openInterestQuantity: nullableNumber(row.open_interest_quantity),
      openInterestChange: nullableNumber(row.open_interest_change_percent_24h),
      longLiquidations: nullableNumber(row.long_liquidation_usd_24h),
      shortLiquidations: nullableNumber(row.short_liquidation_usd_24h),
      funding: nullableNumber(row.funding_rate),
      nextFunding: nullableNumber(row.next_funding_time),
      oiVolumeRatio: nullableNumber(row.open_interest_volume_radio),
      oiVolumeRatioChange: nullableNumber(row.oi_vol_ratio_change_percent_24h)
    });
  }
  return [...markets.values()].sort((a, b) => (b.openInterest ?? -1) - (a.openInterest ?? -1));
}

function backoff(header: string | null, time: number) {
  if (!header) return 60_000;
  const seconds = Number(header);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - time;
  return Number.isFinite(delay) ? Math.max(retryDelay, delay) : 60_000;
}

type Cached = { status: CoinGlassResult["status"]; snapshot?: CoinGlassSnapshot; expiresAt: number };
export function createCoinGlassClient(key: string | undefined, request = fetch, now = Date.now) {
  const apiKey = key?.trim();
  const cache = new Map<string, Cached>();
  const pending = new Map<string, Promise<CoinGlassResult>>();
  let rateLimitedUntil = 0;
  let restrictedUntil = 0;

  return async function getSnapshot(symbol: string): Promise<CoinGlassResult> {
    const base = coinGlassBase(symbol);
    if (!base) return { status: "not-covered" };
    if (!apiKey) return { status: "not-configured" };
    const time = now();
    const prior = cache.get(symbol);
    if (prior) {
      cache.delete(symbol);
      cache.set(symbol, prior);
    }
    const lastSnapshot = prior?.snapshot;
    const failure = (status: CoinGlassResult["status"]): CoinGlassResult =>
      lastSnapshot && now() - lastSnapshot.receivedAt < staleFor ? { status, snapshot: lastSnapshot } : { status };
    if (prior && prior.expiresAt > time) return failure(prior.status);
    const inFlight = pending.get(symbol);
    if (inFlight) return inFlight;
    if (rateLimitedUntil > time) return failure("rate-limited");
    if (restrictedUntil > time) return failure("restricted");
    if (pending.size >= maxConcurrent) return failure("unavailable");

    const fetchSnapshot = async (): Promise<CoinGlassResult> => {
      try {
        const url = new URL(endpoint);
        url.searchParams.set("symbol", base);
        const response = await request(url, {
          headers: { Accept: "application/json", "CG-API-KEY": apiKey },
          cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000)
        });
        const body = await response.json().catch(() => null);
        const code = String(body?.code);
        if (response.status === 429 || code === "429") {
          const time = now();
          rateLimitedUntil = Math.max(rateLimitedUntil, time + backoff(response.headers.get("Retry-After"), time));
          return failure("rate-limited");
        }
        if (response.status === 401 || response.status === 403 || code === "401" || code === "403" ||
            code === "400" && /api\s*key/i.test(String(body?.msg ?? ""))) {
          restrictedUntil = now() + freshFor;
          return failure("restricted");
        }
        if (!response.ok || code !== "0" || !Array.isArray(body.data)) return failure("unavailable");
        const markets = parseMarkets(body.data);
        // Do not infer aliases across contracts (e.g. PEPE and 1000PEPE).
        const binance = markets.find(market => market.exchange.toLowerCase() === "binance" && market.instrument === symbol);
        if (!binance) return { status: "not-covered" };
        return { status: "ready", snapshot: { receivedAt: now(), binanceId: binance.id, markets } };
      } catch {
        return failure("unavailable");
      }
    };
    const task = fetchSnapshot().then(result => {
      const ttl = result.status === "ready" || result.status === "not-covered" ? freshFor : retryDelay;
      cache.delete(symbol);
      cache.set(symbol, { ...result, expiresAt: now() + ttl });
      if (cache.size > cacheSize) cache.delete(cache.keys().next().value!);
      return result;
    }).finally(() => pending.delete(symbol));
    pending.set(symbol, task);
    return task;
  };
}

export const getCoinGlassSnapshot = createCoinGlassClient(process.env.COINGLASS_API_KEY);
