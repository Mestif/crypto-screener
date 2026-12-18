"use client";

import Link from "next/link";
import { ArrowLeft, Bell, BellRing, Dot, PenLine, Slash, Target, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useMarketStore } from "@/store/market-store";
import { MarketChart, type ChartStats, type ChartTool } from "@/components/market-chart";
import { TickerInformation } from "@/components/ticker-information";
import { fetchNatr514, type BinanceInterval } from "@/lib/binance";
import { readAssetCache, saveAssetCache } from "@/lib/asset-cache";
import { formatChange, formatValue, nullableNumber, oiChange, type ContractInfo, type SymbolInfo } from "@/lib/ticker-details";
import type { AssetInfo } from "@/lib/server/asset-info";

type MarketDetailProps = { symbol: string; initialInterval?: string };
type OpenInterestPoint = SymbolInfo["openInterestHistory"][number];
const intervals: BinanceInterval[] = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1w"];
const layoutStorageKey = "screener.workspace.layout.v1";

export function MarketDetail({ initialInterval, symbol }: MarketDetailProps) {
  const [info, setInfo] = useState<SymbolInfo | null>(null);
  const [asset, setAsset] = useState<AssetInfo | null>(null);
  const [assetState, setAssetState] = useState<"loading" | "ready" | "error">("loading");
  const [assetRetry, setAssetRetry] = useState(0);
  const [stats, setStats] = useState<ChartStats | null>(null);
  const [natr514, setNatr514] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [interval, setInterval] = useState<BinanceInterval>(() => normalizeInterval(initialInterval));
  const [drawingTool, setDrawingTool] = useState<ChartTool>("cursor");
  const [clearObjectsSignal, setClearObjectsSignal] = useState(0);
  const [showPoc, setShowPoc] = useState(false);
  const marketSnapshot = useMarketStore(state => state.snapshots.find(item => item.symbol === symbol));
  const marketNatr = marketSnapshot?.natr;
  const [contract, setContract] = useState<ContractInfo | null>(null);
  const [marketRetry, setMarketRetry] = useState(0);
  const [liveOpenInterest, setLiveOpenInterest] = useState<SymbolInfo["openInterest"] | null>(null);
  const [openInterestPoints, setOpenInterestPoints] = useState<OpenInterestPoint[]>([]);
  const openInterestPriceRef = useRef(0);

  useEffect(() => {
    const theme = readSavedTheme();
    document.body.dataset.theme = theme;
  }, []);

  useEffect(() => {
    let cancelled = false;

    setInfo(null);
    setStats(null);
    setError(null);
    setNatr514(null);
    void fetchNatr514(symbol)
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
  }, [symbol]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    let loading = false;

    async function load() {
      if (loading) return;
      loading = true;
      try {
        const response = await fetch(`/api/binance/symbol-info?symbol=${encodeURIComponent(symbol)}&orderFlow=0`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) {
          throw new Error(`symbol info failed: ${response.status}`);
        }
        const payload = (await response.json()) as SymbolInfo;
        if (!cancelled) {
          setInfo(payload);
          setLiveOpenInterest(current => payload.openInterest && (!current || payload.openInterest.time >= current.time) ? payload.openInterest : current);
          setOpenInterestPoints((current) => mergeOpenInterestPoints([...payload.openInterestHistory, ...current], openInterestToPoint(payload.openInterest, number(payload.ticker?.lastPrice))));
          setError(!payload.ticker || !payload.premium ? "Часть показателей временно недоступна" : null);
        }
      } catch (requestError) {
        if (!cancelled) {
          setError(requestError instanceof Error ? requestError.message : "symbol info failed");
        }
      } finally { loading = false; }
    }

    void load();
    const timer = window.setInterval(load, 30_000);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [symbol, marketRetry]);

  useEffect(() => {
    const controller = new AbortController();
    const cached = readAssetCache(localStorage, symbol);
    setAsset(cached);
    const ttl = cached?.providerStatus === "offline" ? 300_000 : 1_800_000;
    if (!assetRetry && cached && Date.now() - cached.updatedAt < ttl) { setAssetState("ready"); return () => controller.abort(); }
    setAssetState("loading");
    void fetch(`/api/binance/asset-info?symbol=${encodeURIComponent(symbol)}${assetRetry ? "&refresh=1" : ""}`, { signal: controller.signal, cache: assetRetry ? "no-store" : "default" })
      .then(async response => {
        if (!response.ok) throw new Error("Asset info unavailable");
        const payload = await response.json() as AssetInfo;
        if (controller.signal.aborted) return;
        setAsset(payload);
        saveAssetCache(localStorage, payload);
        setAssetState("ready");
      }).catch(() => { if (!controller.signal.aborted) setAssetState("error"); });
    return () => controller.abort();
  }, [symbol, assetRetry]);

  useEffect(() => {
    let cancelled = false;

    async function loadOpenInterest() {
      try {
        const response = await fetch(`/api/binance/open-interest?symbol=${encodeURIComponent(symbol)}`, { cache: "no-store" });
        if (!response.ok) {
          throw new Error(`open interest failed: ${response.status}`);
        }
        const payload = (await response.json()) as NonNullable<SymbolInfo["openInterest"]>;
        if (cancelled) {
          return;
        }
        setLiveOpenInterest(payload);
        setOpenInterestPoints((current) => mergeOpenInterestPoints(current, openInterestToPoint(payload, openInterestPriceRef.current)));
      } catch {
        // The historical OI snapshot remains visible; the next tick retries.
      }
    }

    setLiveOpenInterest(null);
    setOpenInterestPoints([]);
    void loadOpenInterest();
    const timer = window.setInterval(loadOpenInterest, 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [symbol]);

  useEffect(() => {
    setInterval(normalizeInterval(initialInterval));
  }, [initialInterval, symbol]);

  useEffect(() => {
    openInterestPriceRef.current = stats?.currentPrice ?? number(info?.ticker?.lastPrice);
  }, [info?.ticker?.lastPrice, stats?.currentPrice]);

  useEffect(() => {
    const controller = new AbortController();
    setContract(null);
    const load = () => {
      void fetch(`/api/binance/contract-info?symbol=${encodeURIComponent(symbol)}`, { signal: controller.signal }).then(async response => {
        if (!response.ok) return;
        const payload = await response.json() as ContractInfo;
        if (!controller.signal.aborted && payload.symbol === symbol) setContract(payload);
      }).catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 900_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [symbol]);

  const lastPrice = stats?.currentPrice ?? marketSnapshot?.price ?? nullableNumber(info?.ticker?.lastPrice);
  const change = marketSnapshot?.change24h ?? nullableNumber(info?.ticker?.priceChangePercent);
  const resolvedNatr = marketNatr && marketNatr > 0 ? marketNatr : natr514;
  const assetSummary = asset ?? info?.assetSummary ?? null;
  const points = openInterestPoints.length ? openInterestPoints : info?.openInterestHistory ?? [];
  const currentOi = nullableNumber(liveOpenInterest?.openInterest ?? info?.openInterest?.openInterest);
  const oiDelta = oiChange(points, Date.now(), 300_000);

  return <main className="min-h-screen min-w-0 bg-surface text-slate-100">
    <header className="sticky top-0 z-40 flex h-16 min-w-0 items-center justify-between gap-3 border-b border-line bg-panel px-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <Link aria-label="Основная панель" title="Основная панель" href="/" className="flex h-8 shrink-0 items-center gap-2 rounded border border-line bg-surface px-2.5 text-xs text-slate-300 transition hover:text-slate-100"><ArrowLeft size={15} /><span className="hidden sm:inline">Основная панель</span></Link>
        <div className="min-w-0"><div className="flex min-w-0 items-center gap-2"><h1 className="truncate text-[15px] font-semibold">{symbol}</h1><span className="hidden text-[10px] text-slate-500 lg:inline">BINANCE FUTURES</span></div><div className="mt-0.5 truncate text-[10px] text-slate-500">{assetSummary?.title ?? "USDT-M Futures"}{assetSummary?.assetClass ? ` · ${assetSummary.assetClass}` : ""}</div></div>
      </div>
      <div className="flex shrink-0 items-center gap-4">
        <div className="text-right"><div className="text-[15px] font-semibold tabular-nums">{formatValue(lastPrice, lastPrice && lastPrice >= 1 ? 4 : 8)}<span className="ml-1 text-[10px] font-normal text-slate-500">USDT</span></div><div className={`mt-0.5 text-[11px] ${change === null || change === 0 ? "text-slate-500" : change > 0 ? "text-emerald-300" : "text-red-300"}`}>{formatChange(change)}<span className="ml-1 text-slate-500">24ч</span></div></div>
        <div className="hidden border-l border-line pl-4 text-right text-[11px] text-slate-400 md:block"><div>V {formatValue(marketSnapshot?.volume24h ?? nullableNumber(info?.ticker?.quoteVolume), 1, true)} USDT</div><div className="mt-1">NATR {resolvedNatr === null ? "—" : `${formatValue(resolvedNatr, 2)}%`}</div></div>
      </div>
    </header>

    <section aria-label="График цены" className="min-w-0 border-b border-line">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-line bg-panel/50 px-3 sm:px-5">
        <div className="flex items-center gap-1 py-1">
          <ToolButton active={showPoc} label="POC · показать/скрыть Point of Control" onClick={() => setShowPoc(value => !value)}><Target size={14} /></ToolButton>
          <span className="mx-1 h-4 border-l border-line" />
          <ToolButton active={drawingTool === "line"} label="Линия · наклонная линия по двум точкам" onClick={() => setDrawingTool(value => value === "line" ? "cursor" : "line")}><Slash size={14} /></ToolButton>
          <ToolButton active={drawingTool === "ray"} label="Луч · горизонтальный уровень от точки вправо" onClick={() => setDrawingTool(value => value === "ray" ? "cursor" : "ray")}><Dot size={22} /><span className="-ml-2.5 h-px w-2.5 bg-current" /></ToolButton>
          <ToolButton active={drawingTool === "alert"} label="Алерт · уведомить при пересечении цены" onClick={() => setDrawingTool(value => value === "alert" ? "cursor" : "alert")}>{drawingTool === "alert" ? <BellRing size={14} /> : <Bell size={14} />}</ToolButton>
          <ToolButton active={drawingTool === "marker"} label="Маркер · свободное рисование" onClick={() => setDrawingTool(value => value === "marker" ? "cursor" : "marker")}><PenLine size={14} /></ToolButton>
          <ToolButton active={false} label="Удалить все объекты" onClick={() => setClearObjectsSignal(value => value + 1)}><Trash2 size={14} /></ToolButton>
        </div>
        <div className="flex items-center gap-2"><span className="hidden text-[10px] text-slate-500 sm:inline">{info?.exchange?.contractType === "TRADIFI_PERPETUAL" ? "TradFi perpetual" : "USDT-M perpetual"}</span><select aria-label="Таймфрейм" className="h-7 rounded border border-line bg-surface px-2 text-xs text-slate-200 outline-none" value={interval} onChange={event => setInterval(event.target.value as BinanceInterval)}>{intervals.map(value => <option key={value} value={value}>{value}</option>)}</select></div>
      </div>
      <MarketChart key={symbol} className="h-[360px] w-full md:h-[480px] 2xl:h-[540px]" clearObjectsSignal={clearObjectsSignal} drawingTool={drawingTool} historyDepth="deep" interval={interval} onDrawingToolChange={setDrawingTool} onStatsChange={setStats} showPoc={showPoc} showWatermark symbol={symbol} />
    </section>

    <section aria-label="Открытый интерес" className="border-b border-line bg-panel/25 px-3 py-3 sm:px-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div className="flex items-baseline gap-3"><h2 className="text-xs font-semibold text-slate-300">Открытый интерес</h2><span className="text-[10px] text-slate-500">{info?.exchange?.baseAsset ?? symbol.replace(/USDT$/, "")}</span></div><div className="flex items-center gap-3 text-[11px]"><span className="text-slate-300">{formatValue(currentOi, 2, true)}</span><span className={oiDelta === null || oiDelta === 0 ? "text-slate-500" : oiDelta > 0 ? "text-emerald-300" : "text-red-300"}>{formatChange(oiDelta)}<span className="ml-1 text-slate-500">5м</span></span><span className="hidden text-[10px] text-slate-500 sm:inline">{liveOpenInterest?.time ? new Date(liveOpenInterest.time).toLocaleTimeString("ru-RU", { hour12: false }) : "Ожидание"}</span></div></div>
      <OpenInterestChart points={points} />
    </section>

    <TickerInformation symbol={symbol} info={info} asset={assetSummary} assetState={assetState}
      onRefreshAsset={() => setAssetRetry(value => value + 1)} onRefreshMarket={() => setMarketRetry(value => value + 1)}
      error={error} lastPrice={lastPrice} natr={resolvedNatr} openInterest={liveOpenInterest ?? info?.openInterest ?? null} points={points} contract={contract} />
  </main>;
}
function normalizeInterval(value: string | undefined): BinanceInterval {
  return intervals.includes(value as BinanceInterval) ? (value as BinanceInterval) : "1m";
}

function readSavedTheme(): string {
  try {
    const raw = window.localStorage.getItem(layoutStorageKey);
    if (!raw) {
      return "terminal";
    }
    const parsed = JSON.parse(raw) as { theme?: unknown };
    return typeof parsed.theme === "string" ? parsed.theme : "terminal";
  } catch {
    return "terminal";
  }
}

function openInterestToPoint(openInterest: SymbolInfo["openInterest"] | null, price: number): OpenInterestPoint | null {
  const value = number(openInterest?.openInterest);
  if (!openInterest || value <= 0) {
    return null;
  }
  return {
    sumOpenInterest: openInterest.openInterest,
    sumOpenInterestValue: String(value * Math.max(0, price)),
    timestamp: openInterest.time ?? Date.now()
  };
}

function mergeOpenInterestPoints(points: OpenInterestPoint[], next?: OpenInterestPoint | null): OpenInterestPoint[] {
  const byTime = new Map<number, OpenInterestPoint>();
  for (const point of [...points, ...(next ? [next] : [])]) {
    const timestamp = Number(point.timestamp);
    const value = number(point.sumOpenInterest);
    if (!Number.isFinite(timestamp) || timestamp <= 0 || value <= 0) {
      continue;
    }
    byTime.set(Math.floor(timestamp / 1000) * 1000, point);
  }
  return Array.from(byTime.values())
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-720);
}

function ToolButton({
  active,
  children,
  label,
  onClick
}: {
  active: boolean;
  children: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      className={`group relative flex h-7 w-7 cursor-pointer items-center justify-center rounded transition ${
        active ? "bg-slate-700/70 text-slate-100 shadow-sm" : "text-slate-500 hover:bg-slate-700/45 hover:text-slate-200"
      }`}
      onClick={onClick}
      type="button"
    >
      {children}
      <TooltipLabel>{label}</TooltipLabel>
    </button>
  );
}

function TooltipLabel({ children }: { children: ReactNode }) {
  return (
    <span className="pointer-events-none absolute left-0 top-full z-50 mt-2 whitespace-nowrap rounded-md border border-line/80 bg-panel px-2 py-1 text-[10px] font-medium leading-none text-slate-200 opacity-0 shadow-lg shadow-black/30 transition-opacity delay-150 group-hover:opacity-100 group-focus-visible:opacity-100">
      {children}
    </span>
  );
}

function OpenInterestChart({ points }: { points: SymbolInfo["openInterestHistory"] }) {
  const width = 1000;
  const height = 145;
  const padding = { top: 12, right: 18, bottom: 30, left: 52 };
  const values = points.map((point) => number(point.sumOpenInterest)).filter((value) => value > 0);

  if (points.length < 2 || values.length < 2) {
    return (
      <div className="flex h-[145px] items-center justify-center text-xs text-slate-500">
        Нет данных OI
      </div>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(Number.EPSILON, max - min);
  const plotWidth = width - padding.left - padding.right;
  const firstTime = points[0].timestamp;
  const timeSpan = Math.max(1, points.at(-1)!.timestamp - firstTime);
  const plotHeight = height - padding.top - padding.bottom;
  const path = points
    .map((point, index) => {
      const x = padding.left + ((point.timestamp - firstTime) / timeSpan) * plotWidth;
      const y = padding.top + (1 - (number(point.sumOpenInterest) - min) / span) * plotHeight;
      return `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(" ");
  const last = points[points.length - 1];
  const first = points[0];
  const change = ((number(last.sumOpenInterest) - number(first.sumOpenInterest)) / Math.max(1, number(first.sumOpenInterest))) * 100;
  const lineColor = change >= 0 ? "#34d399" : "#f87171";

  return (
    <div>
      <svg className="h-[145px] w-full overflow-visible" preserveAspectRatio="none" viewBox={`0 0 ${width} ${height}`}>
        <line stroke="rgba(148,163,184,0.16)" x1={padding.left} x2={width - padding.right} y1={padding.top} y2={padding.top} />
        <line stroke="rgba(148,163,184,0.16)" x1={padding.left} x2={width - padding.right} y1={height / 2} y2={height / 2} />
        <line stroke="rgba(148,163,184,0.16)" x1={padding.left} x2={width - padding.right} y1={height - padding.bottom} y2={height - padding.bottom} />
        <path d={`${path} L ${width - padding.right} ${height - padding.bottom} L ${padding.left} ${height - padding.bottom} Z`} fill={lineColor} opacity="0.08" />
        <path d={path} fill="none" stroke={lineColor} strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <text fill="#64748b" fontSize="11" x={padding.left} y={height - 10}>
          {formatDateTime(first.timestamp)}
        </text>
        <text fill="#64748b" fontSize="11" textAnchor="end" x={width - padding.right} y={height - 10}>
          {formatDateTime(last.timestamp)}
        </text>
        <text fill="#94a3b8" fontSize="11" textAnchor="end" x={padding.left - 8} y={padding.top + 4}>
          {compact(max)}
        </text>
        <text fill="#94a3b8" fontSize="11" textAnchor="end" x={padding.left - 8} y={height - padding.bottom}>
          {compact(min)}
        </text>
      </svg>
    </div>
  );
}

function number(value: string | number | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function compact(value: number): string {
  if (!Number.isFinite(value)) {
    return "-";
  }
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(value);
}

function formatDateTime(value: number): string {
  if (!Number.isFinite(value)) return "-";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date(value));
}
