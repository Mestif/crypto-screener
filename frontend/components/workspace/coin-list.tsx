"use client";
import { ArrowDown, Columns3, Star } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import type { MarketSnapshot } from "@/lib/markets";

type Sort = "change24h" | "natr" | "volume24h" | "tradeCount";
type Props = {
  favorites: string[]; snapshots: MarketSnapshot[]; selectedSymbol: string | null; hasMarketData: boolean;
  sortBy: Sort; onSortChange: (sort: Sort) => void;
  onFavoriteToggle: (symbol: string) => void; onPreload?: (symbol: string) => void; onSelect: (symbol: string) => void;
  onCancelPreload?: (symbol: string) => void;
  onOpenChart: (symbol: string, trigger: HTMLButtonElement) => void;
};
const columns: { key: Sort; label: string; width: string }[] = [
  { key: "change24h", label: "24ч", width: "var(--watchlist-change, 44px)" },
  { key: "natr", label: "NATR 5/14", width: "var(--watchlist-natr, 55px)" },
  { key: "volume24h", label: "Объём", width: "var(--watchlist-volume, 43px)" },
  { key: "tradeCount", label: "Сделки", width: "var(--watchlist-trades, 40px)" }
];
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const prices = [2, 4, 6, 8].map(maximumFractionDigits => new Intl.NumberFormat("en-US", { maximumFractionDigits }));
const storageKey = "screener.watchlist.columns.v1";

export const CoinList = memo(function CoinList(props: Props) {
  const [shown, setShown] = useState<Sort[]>(() => {
    try { const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null"); return Array.isArray(saved) ? saved.filter(key => columns.some(column => column.key === key)) : columns.map(column => column.key); }
    catch { return columns.map(column => column.key); }
  });
  const [menu, setMenu] = useState(false);
  const columnsControl = useRef<HTMLDivElement>(null);
  const columnsButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { localStorage.setItem(storageKey, JSON.stringify(shown)); }, [shown]);
  useEffect(() => {
    if (!menu) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !columnsControl.current?.contains(event.target)) setMenu(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [menu]);
  const grid = `minmax(40px,1fr) var(--watchlist-price, 59px) ${columns.filter(column => shown.includes(column.key)).map(column => column.width).join(" ")}`;
  return <aside aria-labelledby="watchlist-heading" className="glass-panel workspace-watchlist flex min-h-0 min-w-0 flex-col border border-line bg-panel">
    <header className="workspace-watchlist-header flex shrink-0 items-center justify-between border-b border-line px-3">
      <div className="flex min-w-0 items-center gap-2">
        <h2 id="watchlist-heading" className="text-[14px] font-semibold text-slate-100">Watchlist</h2>
        <span className="workspace-watchlist-count" aria-label={`Контрактов: ${props.snapshots.length}`}>{props.snapshots.length}</span>
      </div>
      <div ref={columnsControl} className="relative" onKeyDown={event => { if (event.key === "Escape" && menu) { event.stopPropagation(); setMenu(false); columnsButton.current?.focus(); } }}>
        <button ref={columnsButton} aria-label="Колонки списка" aria-controls="watchlist-columns" aria-expanded={menu} title="Колонки списка" type="button" className="workspace-button" onClick={() => setMenu(value => !value)}><Columns3 size={14} /></button>
        {menu && <div id="watchlist-columns" className="absolute right-0 top-8 z-30 w-40 rounded-md border border-line bg-panel p-2 shadow-lg">
          {columns.map(column => <label key={column.key} className="flex items-center gap-2 px-1 py-1.5 text-xs text-slate-200">
            <input type="checkbox" checked={shown.includes(column.key)} onChange={event => setShown(current => event.target.checked ? [...current, column.key] : current.filter(key => key !== column.key))} />{column.label}
          </label>)}
        </div>}
      </div>
    </header>
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="min-w-max">
        <div className="workspace-watchlist-labels sticky top-0 z-10 grid grid-cols-[18px_minmax(0,1fr)] gap-0.5 border-b border-line px-[5px] text-[10px] font-medium text-slate-400">
          <span aria-hidden />
          <div className="grid min-h-7 items-center gap-0.5" style={{ gridTemplateColumns: grid }}>
            <span>Тикер</span><span className="text-right">Цена</span>
            {columns.filter(column => shown.includes(column.key)).map(column => <button key={column.key} type="button" title={`${column.label}: по убыванию`} aria-pressed={props.sortBy === column.key} onClick={() => props.onSortChange(column.key)} className="workspace-sort flex min-h-6 items-center justify-end gap-0.5 whitespace-nowrap hover:text-slate-100">
              {props.sortBy === column.key && <ArrowDown aria-hidden size={9} className="shrink-0" />}{column.label}
            </button>)}
          </div>
        </div>
        {props.snapshots.map(snapshot => <CoinRow key={snapshot.symbol} snapshot={snapshot} selected={snapshot.symbol === props.selectedSymbol} favorite={props.favorites.includes(snapshot.symbol)} onFavoriteToggle={props.onFavoriteToggle} onPreload={props.onPreload} onCancelPreload={props.onCancelPreload} onSelect={props.onSelect} onOpenChart={props.onOpenChart} shown={shown} grid={grid} />)}
      </div>
      {props.snapshots.length === 0 && <p className="px-3 py-6 text-center text-xs text-slate-400">
        {props.hasMarketData ? "Под фильтры не подходит ни один контракт" : "Ожидаем список контрактов"}
      </p>}
    </div>
  </aside>;
});

const CoinRow = memo(function CoinRow({ snapshot, selected, favorite, onFavoriteToggle, onPreload, onCancelPreload, onSelect, onOpenChart, shown, grid }: {
  snapshot: MarketSnapshot; selected: boolean; favorite: boolean; shown: Sort[]; grid: string;
  onFavoriteToggle: Props["onFavoriteToggle"]; onPreload: Props["onPreload"]; onSelect: Props["onSelect"];
  onCancelPreload: Props["onCancelPreload"];
  onOpenChart: Props["onOpenChart"];
}) {
  const price = prices[snapshot.price >= 100 ? 0 : snapshot.price >= 1 ? 1 : snapshot.price >= 0.001 ? 2 : 3].format(snapshot.price);
  const ticker = snapshot.symbol.replace(/USDT$/, "");
  return <div onMouseEnter={() => onPreload?.(snapshot.symbol)} onMouseLeave={() => onCancelPreload?.(snapshot.symbol)}
    onFocusCapture={() => onPreload?.(snapshot.symbol)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) onCancelPreload?.(snapshot.symbol); }}
    className="workspace-coin-row grid grid-cols-[18px_minmax(0,1fr)] items-center gap-0.5 border-b border-line/50 px-[5px] text-[11px]" data-selected={selected}>
    <button type="button" aria-pressed={favorite} aria-label={`${favorite ? "Убрать" : "Добавить"} ${snapshot.symbol} в избранное`} title={favorite ? "Убрать из избранного" : "В избранное"} onClick={() => onFavoriteToggle(snapshot.symbol)} className={`grid h-7 w-[18px] place-items-center rounded ${favorite ? "text-amber-300" : "text-slate-400 hover:text-slate-200"}`}><Star size={12} fill={favorite ? "currentColor" : "none"} /></button>
    <button type="button" aria-label={ticker} aria-current={selected ? "true" : undefined} aria-keyshortcuts="Shift+Enter" title={snapshot.symbol} className="grid min-h-8 items-center gap-0.5 rounded-sm text-left tabular-nums focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1" style={{ gridTemplateColumns: grid }}
      onClick={event => { if (!event.ctrlKey) onSelect(snapshot.symbol); }}
      onContextMenu={event => { event.preventDefault(); onOpenChart(snapshot.symbol, event.currentTarget); }}
      onKeyDown={event => { if (event.key === "Enter" && event.shiftKey) { event.preventDefault(); onOpenChart(snapshot.symbol, event.currentTarget); } }}>
      <span className="truncate font-semibold text-slate-100">{ticker}</span>
      <span className="text-right text-slate-300">{price}</span>
      {shown.includes("change24h") && <span className={`text-right ${snapshot.change24h >= 0 ? "text-emerald-400" : "text-red-400"}`}>{snapshot.change24h > 0 ? "+" : ""}{snapshot.change24h.toFixed(1)}%</span>}
      {shown.includes("natr") && <span className="text-right text-slate-300">{snapshot.natr > 0 ? snapshot.natr.toFixed(2) : "..."}</span>}
      {shown.includes("volume24h") && <span className="text-right text-slate-400">{compact.format(snapshot.volume24h)}</span>}
      {shown.includes("tradeCount") && <span className="text-right text-slate-400">{compact.format(snapshot.tradeCount)}</span>}
    </button>
  </div>;
});
