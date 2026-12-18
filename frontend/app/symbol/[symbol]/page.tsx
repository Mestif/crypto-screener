import { MarketDetail } from "@/components/market-detail";

type SymbolPageProps = {
  params: Promise<{
    symbol: string;
  }>;
  searchParams: Promise<{
    interval?: string;
  }>;
};

export default async function SymbolPage({ params, searchParams }: SymbolPageProps) {
  const { symbol } = await params;
  const { interval } = await searchParams;

  return <MarketDetail initialInterval={interval} symbol={decodeURIComponent(symbol).toUpperCase()} />;
}
