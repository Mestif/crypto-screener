export type CoinGlassMarket = {
  id: string;
  exchange: string;
  instrument: string;
  pair: string;
  price: number | null;
  index: number | null;
  priceChange: number | null;
  volume: number | null;
  volumeChange: number | null;
  buyVolume: number | null;
  sellVolume: number | null;
  buyCount: number | null;
  sellCount: number | null;
  openInterest: number | null;
  openInterestQuantity: number | null;
  openInterestChange: number | null;
  longLiquidations: number | null;
  shortLiquidations: number | null;
  funding: number | null;
  nextFunding: number | null;
  oiVolumeRatio: number | null;
  oiVolumeRatioChange: number | null;
};

export type CoinGlassSnapshot = {
  receivedAt: number;
  binanceId: string;
  markets: CoinGlassMarket[];
};

export type CoinGlassStatus = "ready" | "not-configured" | "not-covered" | "restricted" | "rate-limited" | "unavailable";
export type CoinGlassResult = { status: CoinGlassStatus; snapshot?: CoinGlassSnapshot };

export function coinGlassBase(symbol: string): string | null {
  return /^([A-Z0-9]{1,24})USDT$/.exec(symbol)?.[1] ?? null;
}
