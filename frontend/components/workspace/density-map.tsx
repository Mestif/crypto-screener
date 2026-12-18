"use client";

import type { MarketSnapshot } from "@/lib/markets";

type DensityMapProps = {
  snapshots: MarketSnapshot[];
  depth: number;
};

export function DensityMap({ snapshots, depth }: DensityMapProps) {
  const rows = snapshots
    .slice()
    .sort((a, b) => b.volume24h - a.volume24h)
    .slice(0, 18);

  return (
    <aside className="w-[310px] border-l border-line bg-[#10171f]">
      <header className="border-b border-line px-3 py-2">
        <h2 className="text-sm font-semibold">Карта плотностей</h2>
        <p className="text-xs text-slate-500">Глубина {depth}% · большие лимитные заявки</p>
      </header>
      <div className="grid grid-cols-[1fr_1px_1fr] px-3 py-3 text-xs">
        <div className="space-y-1">
          {rows.map((row, index) => (
            <DensityPill key={`ask-${row.symbol}`} side="ask" snapshot={row} strength={index} />
          ))}
        </div>
        <div className="bg-line" />
        <div className="space-y-1">
          {rows.map((row, index) => (
            <DensityPill key={`bid-${row.symbol}`} side="bid" snapshot={row} strength={index} />
          ))}
        </div>
      </div>
    </aside>
  );
}

function DensityPill({
  side,
  snapshot,
  strength
}: {
  side: "bid" | "ask";
  snapshot: MarketSnapshot;
  strength: number;
}) {
  const size = snapshot.volume24h * (0.004 + strength * 0.0004);
  const distance = 0.2 + strength * 0.17;
  const color = side === "bid" ? "bg-emerald-500/20 text-emerald-200" : "bg-red-500/20 text-red-200";

  return (
    <div className={`rounded px-2 py-1 ${color}`}>
      <div className="flex justify-between gap-2">
        <span>{snapshot.symbol.replace("USDT", "")}</span>
        <span>{compact(size)}</span>
      </div>
      <div className="text-[10px] opacity-70">{distance.toFixed(1)}% от цены</div>
    </div>
  );
}

function compact(value: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(value);
}
