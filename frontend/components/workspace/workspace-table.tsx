"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { MarketSnapshot } from "@/lib/markets";

type WorkspaceTableProps = {
  favorites: string[];
  snapshots: MarketSnapshot[];
};

export function WorkspaceTable({ favorites, snapshots }: WorkspaceTableProps) {
  return (
    <section className="h-full overflow-auto bg-surface">
      <table className="w-full min-w-[1500px] border-collapse text-left text-xs">
        <thead className="sticky top-0 bg-panel text-slate-400">
          <tr>
            {[
              "Symbol",
              "Price",
              "24h %",
              "Volume",
              "RelVol",
              "NATR 5/14",
              "Funding",
              "OI Chg",
              "Delta",
              "CVD",
              "RSI",
              "ADX",
              "Trend",
              "Momentum",
              "Scalp"
            ].map((header) => (
              <th className="border-b border-line px-3 py-2 font-medium" key={header}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {snapshots.map((snapshot) => (
            <tr className="border-b border-line/70 hover:bg-[#17202a]" key={snapshot.symbol}>
              <td className="px-3 py-2">
                <Link className="font-semibold text-accent" href={`/symbol/${snapshot.symbol}`}>
                  {favorites.includes(snapshot.symbol) ? "★ " : ""}
                  {snapshot.symbol}
                </Link>
              </td>
              <Cell>{format(snapshot.price)}</Cell>
              <Cell tone={snapshot.change24h >= 0 ? "green" : "red"}>{signed(snapshot.change24h)}%</Cell>
              <Cell>{compact(snapshot.volume24h)}</Cell>
              <Cell>{format(snapshot.relativeVolume)}x</Cell>
              <Cell>{format(snapshot.natr)}%</Cell>
              <Cell tone={snapshot.funding >= 0 ? "green" : "red"}>{signed(snapshot.funding)}%</Cell>
              <Cell tone={snapshot.openInterestChange >= 0 ? "green" : "red"}>{signed(snapshot.openInterestChange)}%</Cell>
              <Cell tone={snapshot.delta >= 0 ? "green" : "red"}>{compact(snapshot.delta)}</Cell>
              <Cell>{compact(snapshot.cvd)}</Cell>
              <Cell>{format(snapshot.rsi)}</Cell>
              <Cell>{format(snapshot.adx)}</Cell>
              <Cell>{snapshot.trendScore}</Cell>
              <Cell>{snapshot.momentumScore}</Cell>
              <Cell>{snapshot.scalpScore}</Cell>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Cell({ children, tone }: { children: ReactNode; tone?: "green" | "red" }) {
  const color = tone === "green" ? "text-accent" : tone === "red" ? "text-red-300" : "text-slate-300";
  return <td className={`whitespace-nowrap px-3 py-2 ${color}`}>{children}</td>;
}

function format(value: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: Math.abs(value) >= 100 ? 2 : 4
  }).format(value);
}

function compact(value: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(value);
}

function signed(value: number): string {
  return `${value > 0 ? "+" : ""}${format(value)}`;
}
