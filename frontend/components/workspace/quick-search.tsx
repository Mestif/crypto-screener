"use client";

import { Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MarketSnapshot } from "@/lib/markets";

type QuickSearchProps = {
  open: boolean;
  snapshots: MarketSnapshot[];
  onClose: () => void;
  onSelect: (symbol: string) => void;
};

export function QuickSearch({ open, snapshots, onClose, onSelect }: QuickSearchProps) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    setActive(0);
    return () => previous?.focus();
  }, [open]);
  const results = useMemo(() => {
    const normalized = query.trim().toUpperCase();
    return snapshots
      .filter((snapshot) => !normalized || snapshot.symbol.includes(normalized))
      .sort((a, b) => b.scalpScore - a.scalpScore)
      .slice(0, 12);
  }, [query, snapshots]);

  if (!open) {
    return null;
  }

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Поиск монеты" className="fixed inset-0 z-[80] bg-black/70 p-3 backdrop-blur-sm sm:p-6" onKeyDown={event => {
      if (event.key === "Escape") { event.stopPropagation(); onClose(); }
      if (event.key === "ArrowDown") { event.preventDefault(); setActive(i => Math.min(i + 1, Math.max(0, results.length - 1))); }
      if (event.key === "ArrowUp") { event.preventDefault(); setActive(i => Math.max(0, i - 1)); }
      if (event.key === "Enter" && results[active]) { event.preventDefault(); onSelect(results[active].symbol); onClose(); }
      if (event.key === "Tab") {
        const targets = dialogRef.current?.querySelectorAll<HTMLElement>("input,button");
        if (targets?.length && event.shiftKey && document.activeElement === targets[0]) { event.preventDefault(); targets[targets.length - 1].focus(); }
        else if (targets?.length && !event.shiftKey && document.activeElement === targets[targets.length - 1]) { event.preventDefault(); targets[0].focus(); }
      }
    }}>
      <div className="mx-auto mt-10 max-w-2xl overflow-hidden rounded-lg border border-line/80 bg-panel/95 shadow-2xl ring-1 ring-white/[0.03]">
        <header className="flex items-center gap-3 border-b border-line/70 bg-surface/45 px-4 py-3">
          <Search className="h-4 w-4 text-slate-500" />
          <input
            autoFocus
            aria-label="Тикер монеты"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-slate-100 outline-none placeholder:text-slate-500"
            onChange={(event) => { setQuery(event.target.value); setActive(0); }}
            placeholder="Быстрый поиск монеты"
            value={query}
          />
          <button aria-label="Закрыть поиск монеты" className="rounded-md p-1 text-slate-400 hover:bg-surface hover:text-slate-200" onClick={onClose} type="button">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="max-h-[min(520px,calc(100dvh-8rem))] overflow-y-auto py-1.5">
          {results.map((snapshot, index) => (
            <button type="button"
              className={`grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 border-l-2 px-4 py-2 text-left text-[13px] hover:bg-surface sm:grid-cols-[110px_minmax(0,1fr)_70px] ${active === index ? "border-accent bg-accent/10" : "border-transparent"}`}
              key={snapshot.symbol}
              onClick={() => { onSelect(snapshot.symbol); onClose(); }}
            >
              <span className="font-semibold tracking-[0.01em] text-slate-100">{snapshot.symbol}</span>
              <span className="col-span-2 row-start-2 truncate text-xs text-slate-400 sm:col-span-1 sm:row-auto">
                NATR 5/14 {snapshot.natr.toFixed(2)} · Объём {compact(snapshot.volume24h)}
              </span>
              <span className="text-right font-medium text-slate-300">{snapshot.scalpScore}</span>
            </button>
          ))}
          {results.length === 0 && <p className="px-4 py-3 text-sm text-slate-400">Тикеры не найдены</p>}
        </div>
      </div>
    </div>
  );
}

function compact(value: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(value);
}
