"use client";

import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState
} from "@tanstack/react-table";
import { ArrowUpDown, Columns3, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useMarketStream } from "@/hooks/use-market-stream";
import type { MarketSnapshot } from "@/lib/markets";
import { useMarketStore } from "@/store/market-store";

const columns: ColumnDef<MarketSnapshot>[] = [
  column("symbol", "Symbol"),
  numberColumn("price", "Price"),
  numberColumn("change24h", "24h Change %"),
  numberColumn("volume24h", "Volume"),
  numberColumn("relativeVolume", "Relative Volume"),
  boolColumn("volumeSpike", "Volume Spike"),
  numberColumn("natr", "NATR 5/14"),
  numberColumn("spread", "Spread"),
  numberColumn("funding", "Funding"),
  numberColumn("openInterest", "Open Interest"),
  numberColumn("openInterestChange", "OI Change"),
  numberColumn("liquidationVolume", "Liquidation Volume"),
  numberColumn("longLiquidations", "Long Liquidations"),
  numberColumn("shortLiquidations", "Short Liquidations"),
  numberColumn("delta", "Delta"),
  numberColumn("cvd", "CVD"),
  numberColumn("vwapDistance", "VWAP Distance"),
  numberColumn("ema20", "EMA20"),
  numberColumn("ema50", "EMA50"),
  numberColumn("ema200", "EMA200"),
  numberColumn("rsi", "RSI"),
  numberColumn("macd", "MACD"),
  numberColumn("adx", "ADX"),
  numberColumn("bollingerWidth", "Bollinger Width"),
  numberColumn("volatility", "Volatility"),
  numberColumn("trendScore", "Trend Score"),
  numberColumn("momentumScore", "Momentum Score"),
  numberColumn("scalpScore", "Scalp Score"),
  numberColumn("customScore", "Custom Score")
];

export function ScreenerTable() {
  useMarketStream();

  const snapshots = useMarketStore((state) => state.snapshots);
  const connectionState = useMarketStore((state) => state.connectionState);
  const lastError = useMarketStore((state) => state.lastError);
  const demoMode = useMarketStore((state) => state.demoMode);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [query, setQuery] = useState("");
  const [columnVisibility, setColumnVisibility] = useState<Record<string, boolean>>({});
  const data = useMemo(() => {
    const normalizedQuery = query.trim().toUpperCase();
    if (!normalizedQuery) {
      return snapshots;
    }
    return snapshots.filter((snapshot) => snapshot.symbol.includes(normalizedQuery));
  }, [query, snapshots]);

  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnVisibility },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel()
  });

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div className="flex h-9 min-w-72 items-center gap-2 rounded border border-line bg-surface px-3">
          <Search className="h-4 w-4 text-slate-500" aria-hidden />
          <input
            className="w-full bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-500"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search symbols"
            value={query}
          />
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span>Rows: {data.length}</span>
          <span>Stream: {demoMode ? "demo" : connectionState}</span>
          {lastError ? <span className="text-amber-300">{lastError}</span> : null}
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto border-b border-line px-5 py-2">
        <span className="flex items-center gap-1 whitespace-nowrap text-xs text-slate-500">
          <Columns3 className="h-3.5 w-3.5" aria-hidden />
          Columns
        </span>
        {table.getAllLeafColumns().map((column) => (
          <label key={column.id} className="flex items-center gap-1 whitespace-nowrap text-xs text-slate-400">
            <input
              checked={column.getIsVisible()}
              className="accent-[#21c782]"
              onChange={column.getToggleVisibilityHandler()}
              type="checkbox"
            />
            {String(column.columnDef.header)}
          </label>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[2600px] border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-panel text-slate-400">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th key={header.id} className="border-b border-line px-3 py-2 font-medium">
                    <button
                      className="flex items-center gap-1"
                      onClick={header.column.getToggleSortingHandler()}
                      type="button"
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                      <ArrowUpDown className="h-3 w-3" aria-hidden />
                    </button>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-10 text-center text-slate-500">
                  Waiting for backend market stream.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="border-b border-line/60 hover:bg-[#17202a]">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="whitespace-nowrap px-3 py-2">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function column(accessorKey: keyof MarketSnapshot, header: string): ColumnDef<MarketSnapshot> {
  return {
    accessorKey,
    header,
    cell: ({ getValue }) => {
      const value = getValue<string>();
      if (accessorKey !== "symbol") {
        return value;
      }

      return (
        <Link className="font-medium text-accent" href={`/symbol/${value}`}>
          {value}
        </Link>
      );
    }
  };
}

function numberColumn(accessorKey: keyof MarketSnapshot, header: string): ColumnDef<MarketSnapshot> {
  return {
    accessorKey,
    header,
    cell: ({ getValue }) => formatNumber(getValue<number>())
  };
}

function boolColumn(accessorKey: keyof MarketSnapshot, header: string): ColumnDef<MarketSnapshot> {
  return {
    accessorKey,
    header,
    cell: ({ getValue }) => (getValue<boolean>() ? "Yes" : "No")
  };
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value) || value === 0) {
    return "-";
  }

  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: value >= 100 ? 2 : 6
  }).format(value);
}
