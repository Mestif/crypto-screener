"use client";

import Link from "next/link";
import { Bell, BellRing, Info, Maximize2, Minimize2, MousePointer2, PenLine, Ruler, Slash, Target, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { MarketChart, type ChartStats, type ChartSyncCrosshair, type ChartTool } from "@/components/market-chart";
import { fetchNatr514, type BinanceInterval, type HistoryDepth } from "@/lib/binance";
import type { MarketSnapshot } from "@/lib/markets";
import type { ScreenerTheme } from "@/components/workspace/top-toolbar";

type ChartTileProps = {
  interval: BinanceInterval;
  refreshMs: number;
  historyDepth: HistoryDepth;
  onIntervalChange: (interval: BinanceInterval) => void;
  snapshot: MarketSnapshot;
  showWatermark: boolean;
  theme: ScreenerTheme;
  tileIndex: number;
  tileLayout: 1 | 2 | 3 | 4;
  syncCrosshair: ChartSyncCrosshair | null;
  onSyncCrosshairChange: (crosshair: ChartSyncCrosshair | null) => void;
  expanded?: boolean;
  onExpand?: (returnFocus: HTMLElement | null) => void;
  onClose?: () => void;
};

const intervals: BinanceInterval[] = ["1m", "5m", "15m", "1h", "4h", "1d"];

export function ChartTile({ historyDepth, interval, onIntervalChange, refreshMs, showWatermark, snapshot, theme, tileIndex, tileLayout, syncCrosshair, onSyncCrosshairChange, expanded = false, onExpand, onClose }: ChartTileProps) {
  const [stats, setStats] = useState<ChartStats | null>(null);
  const [natr514, setNatr514] = useState<number | null>(null);
  const [drawingTool, setDrawingTool] = useState<ChartTool>("cursor");
  const [clearObjectsSignal, setClearObjectsSignal] = useState(0);
  const [showPoc, setShowPoc] = useState(false);
  const hasMarketNatr = snapshot.natr > 0;
  const panelRef = useRef<HTMLElement>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!expanded || !onClose) return;
    const panel = panelRef.current;
    expandButtonRef.current?.focus({ preventScroll: true });
    const handleKeys = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose();
      } else if (event.key === "Tab" && panel) {
        const controls = [...panel.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled)')]
          .filter(control => control.getClientRects().length > 0);
        const focused = document.activeElement;
        const index = controls.indexOf(focused as HTMLElement);
        if (index < 0 || (event.shiftKey ? index === 0 : index === controls.length - 1)) {
          event.preventDefault();
          (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeys, true);
    return () => window.removeEventListener("keydown", handleKeys, true);
  }, [expanded, onClose]);

  useEffect(() => {
    let cancelled = false;
    setNatr514(null);
    if (hasMarketNatr) return;
    void fetchNatr514(snapshot.symbol)
      .then((value) => {
        if (!cancelled) {
          setNatr514(value);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNatr514(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [hasMarketNatr, snapshot.symbol]);

  const detailHref = `/symbol/${snapshot.symbol}?interval=${interval}`;
  const expand = () => { if (!expanded) onExpand?.(expandButtonRef.current); };

  return (
    <div className="min-h-0 min-w-0" style={tileStyle(tileIndex, tileLayout)}>
    <section ref={panelRef} data-chart-symbol={snapshot.symbol} data-chart-interval={interval}
      role={expanded ? "dialog" : undefined} aria-modal={expanded || undefined} aria-label={expanded ? `График ${snapshot.symbol}` : undefined}
      className={`workspace-chart-tile flex min-h-0 min-w-0 flex-col border border-line bg-surface ${expanded ? "workspace-chart-expanded rounded-lg shadow-2xl" : "workspace-chart-card relative h-full rounded-lg"}`}>
      <header className={`flex min-w-0 shrink-0 items-center justify-between gap-1.5 rounded-t-lg border-b border-line bg-panel px-2 ${expanded ? "h-10 sm:gap-3 sm:px-3" : "h-8"}`}>
        <div className="flex min-w-0 items-center gap-1.5">
          <Link className={`truncate font-semibold leading-none text-slate-100 hover:underline ${expanded ? "text-sm" : "text-[12px]"}`} href={detailHref}>
            {snapshot.symbol}
          </Link>
          <span className={`${expanded ? "hidden lg:inline" : "chart-meta-market"} shrink-0 text-[9px] text-slate-500`} title="Binance Futures">{expanded ? "Binance Futures" : "BI-F"}</span>
        </div>
        {expanded && <div role="group" aria-label="Периоды графика" className="hidden h-7 shrink-0 items-center gap-0.5 rounded-md border border-line bg-surface p-0.5 sm:flex">
          {intervals.map(value => <button type="button" key={value} aria-pressed={interval === value} onClick={() => onIntervalChange(value)}
            className={`h-full min-w-8 rounded px-1.5 text-[11px] font-medium ${interval === value ? "bg-panel text-slate-100 ring-1 ring-inset ring-[rgb(var(--color-accent)/0.5)]" : "text-slate-400 hover:text-slate-100"}`}>{value}</button>)}
        </div>}
        <div className="flex shrink-0 items-center gap-1 text-[10px] tabular-nums text-slate-400 sm:gap-1.5">
          <span className={`${expanded ? "hidden min-[390px]:inline" : ""} shrink-0 font-medium ${snapshot.change24h >= 0 ? "text-emerald-300" : "text-red-300"}`} title="Изменение за 24ч">
            {formatPercent(snapshot.change24h)}
          </span>
          <span className={`${expanded ? "hidden min-[840px]:inline" : "chart-meta-volume"} shrink-0 text-slate-400`} title="Объём за 24ч">V {compact(snapshot.volume24h)}</span>
          <span className={`${expanded ? "hidden min-[840px]:inline" : "chart-meta-natr"} shrink-0 text-slate-400`}>NATR {formatSmall(snapshot.natr > 0 ? snapshot.natr : natr514 ?? stats?.natr514)}</span>
          <select
            aria-label={expanded ? "Таймфрейм большого графика" : `Таймфрейм графика ${tileIndex + 1}`}
            className={`${expanded ? "h-7 sm:hidden" : "h-5"} shrink-0 rounded border border-line/60 bg-surface/70 px-1 text-[10px] font-medium text-slate-200 transition hover:border-slate-500/60`}
            onChange={(event) => onIntervalChange(event.target.value as BinanceInterval)}
            value={interval}
          >
            {intervals.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <Link
            className={`group relative grid shrink-0 place-items-center rounded border border-line/60 bg-surface/60 text-slate-400 hover:text-slate-100 ${expanded ? "size-7" : "size-5"}`}
            aria-label={`Информация о ${snapshot.symbol}`}
            href={detailHref}
          >
            <Info size={expanded ? 15 : 12} />
            <TooltipLabel align="right">Информация по монете</TooltipLabel>
          </Link>
          <button ref={expandButtonRef} type="button" aria-label={expanded ? "Свернуть большой график" : `Развернуть график ${snapshot.symbol}`} aria-haspopup={expanded ? undefined : "dialog"}
            className={`group relative grid shrink-0 place-items-center rounded border border-line/60 bg-surface/60 text-slate-400 hover:text-slate-100 ${expanded ? "size-7" : "size-5"}`}
            onClick={expanded ? onClose : expand}>
            {expanded ? <Minimize2 size={15} /> : <Maximize2 size={12} />}
            <TooltipLabel align="right">{expanded ? "Свернуть график" : "Развернуть график"}</TooltipLabel>
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
      <div role="group" aria-label="Инструменты графика" className={`relative z-30 flex shrink-0 flex-col items-center gap-px border-r border-line/70 bg-panel/70 py-1 text-slate-400 ${expanded ? "w-7" : "w-6"}`}>
          {expanded && <ToolButton active={drawingTool === "cursor"} label="Курсор" onClick={() => setDrawingTool("cursor")}><MousePointer2 size={14} /></ToolButton>}
          <ToolButton active={drawingTool === "line"} label="Линия · наклонная линия по двум точкам" onClick={() => setDrawingTool((current) => (current === "line" ? "cursor" : "line"))}>
            <Slash className="h-3.5 w-3.5" />
          </ToolButton>
          <ToolButton active={drawingTool === "ray"} label="Луч · горизонтальный уровень от точки вправо" onClick={() => setDrawingTool((current) => (current === "ray" ? "cursor" : "ray"))}>
            <HorizontalRayIcon />
          </ToolButton>
          <ToolButton active={drawingTool === "marker"} label="Маркер · свободное рисование" onClick={() => setDrawingTool((current) => (current === "marker" ? "cursor" : "marker"))}>
            <PenLine className="h-3.5 w-3.5" />
          </ToolButton>
          <ToolButton active={drawingTool === "ruler"} label="Линейка · изменение цены в процентах" onClick={() => setDrawingTool(current => current === "ruler" ? "cursor" : "ruler")}><Ruler size={14} /></ToolButton>
          <span aria-hidden className="my-0.5 w-4 border-t border-line" />
          <ToolButton active={drawingTool === "alert"} label="Алерт · уведомить при пересечении цены" onClick={() => setDrawingTool((current) => (current === "alert" ? "cursor" : "alert"))}>
            {drawingTool === "alert" ? <BellRing className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
          </ToolButton>
          <ToolButton active={showPoc} label="POC · показать/скрыть Point of Control" onClick={() => setShowPoc((current) => !current)}>
            <Target className="h-3.5 w-3.5" />
          </ToolButton>
          <span aria-hidden className="my-0.5 w-4 border-t border-line" />
          <ToolButton label="Удалить все объекты" onClick={() => setClearObjectsSignal((value) => value + 1)}>
            <Trash2 className="h-3.5 w-3.5" />
          </ToolButton>
      </div>
      <MarketChart
        key={interval}
        className="min-h-0 min-w-0 flex-1"
        clearObjectsSignal={clearObjectsSignal}
        drawingTool={drawingTool}
        historyDepth={historyDepth}
        interval={interval}
        onDrawingToolChange={setDrawingTool}
        onStatsChange={setStats}
        refreshMs={refreshMs}
        onPlotContextMenu={expanded ? undefined : expand}
        deleteDrawingOnContextMenu={expanded}
        showCandleLegend={expanded}
        showPoc={showPoc}
        showWatermark={showWatermark}
        symbol={snapshot.symbol}
        syncCrosshair={syncCrosshair}
        theme={theme}
        onSyncCrosshairChange={onSyncCrosshairChange}
      />
      </div>
    </section>
    </div>
  );
}

function tileStyle(tileIndex: number, tileLayout: 1 | 2 | 3 | 4) {
  if (tileLayout === 3 && tileIndex === 0) {
    return { gridColumn: "1 / -1" };
  }
  return undefined;
}

function ToolButton({
  active,
  children,
  label,
  onClick
}: {
  active?: boolean;
  children: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      aria-pressed={active}
      className={`group relative flex h-6 w-[22px] cursor-pointer items-center justify-center rounded-[5px] transition ${
        active ? "bg-surface text-slate-100 ring-1 ring-inset ring-[rgb(var(--color-accent)/0.5)]" : "text-slate-500 hover:bg-surface hover:text-slate-200"
      }`}
      onClick={onClick}
      type="button"
    >
      {children}
      <TooltipLabel>{label}</TooltipLabel>
    </button>
  );
}

function TooltipLabel({ align = "left", children }: { align?: "left" | "right"; children: ReactNode }) {
  return (
    <span
      className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-md border border-line/80 bg-panel px-2 py-1 text-[10px] font-medium leading-none text-slate-200 opacity-0 shadow-lg shadow-black/30 transition-opacity delay-150 group-hover:opacity-100 group-focus-visible:opacity-100 ${
        align === "right" ? "right-0 top-full mt-1.5" : "left-full top-1/2 ml-2 -translate-y-1/2"
      }`}
    >
      {children}
    </span>
  );
}

function HorizontalRayIcon() {
  return (
    <svg aria-hidden="true" className="h-3.5 w-3.5" fill="none" viewBox="0 0 14 14">
      <circle cx="3.2" cy="7" r="1.6" fill="currentColor" />
      <path d="M5.5 7H12" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
    </svg>
  );
}

function formatPercent(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function compact(value: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(value);
}

function formatSmall(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "-";
  }
  return `${value.toFixed(2)}%`;
}
