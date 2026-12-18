"use client";

import {
  CandlestickSeries,
  CrosshairMode,
  createChart,
  HistogramSeries,
  type HistogramData,
  type IChartApi,
  type ISeriesApi,
  type Logical,
  type UTCTimestamp
} from "lightweight-charts";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { mergeHistory, patchKind, previewCandle } from "@/lib/realtime/candle-data";
import { subscribeKline, subscribeTrade, getKlineHealth, getRecentKline, getTradeHealth, type KlineStreamEvent } from "@/lib/realtime/stream-manager";
import type { Dispatch, MouseEvent, RefObject, SetStateAction } from "react";
import { loadSymbolRules, symbolTickSize } from "@/lib/symbol-rules";
import { DrawingControls } from "@/components/drawing-controls";
import { useDrawingHistory } from "@/hooks/use-drawing-history";
import { isStoredPriceAlert as isPriceAlert, type StoredPriceAlert as PriceAlert } from "@/lib/price-alerts";
import { publishCrosshair, useSyncedCrosshair } from "@/store/crosshair-store";
import { calculateNatr, fetchKlineHistory, fetchKlines, getCachedKlineHistory, type BinanceInterval, type HistoryDepth, type MarketCandleData } from "@/lib/binance";

type MarketChartProps = {
  symbol: string;
  className?: string;
  interval?: BinanceInterval;
  refreshMs?: number;
  historyDepth?: HistoryDepth;
  drawingTool?: ChartTool;
  onDrawingToolChange?: (tool: ChartTool) => void;
  clearObjectsSignal?: number;
  onStatsChange?: (stats: ChartStats) => void;
  onPlotContextMenu?: () => void;
  deleteDrawingOnContextMenu?: boolean;
  showCandleLegend?: boolean;
  showPoc?: boolean;
  showWatermark?: boolean;
  theme?: string;
  syncCrosshair?: ChartSyncCrosshair | null;
  onSyncCrosshairChange?: (crosshair: ChartSyncCrosshair | null) => void;
};

export type ChartStats = {
  currentPrice: number;
  natr514?: number;
};

export type ChartSyncCrosshair = {
  active: boolean;
  price: number;
  percent: number;
  source: string;
  symbol: string;
  time: UTCTimestamp;
  xRatio: number;
};

export type ChartTool = "cursor" | "line" | "ray" | "alert" | "marker" | "ruler";
type Tool = ChartTool;

export type Drawing = {
  locked?: boolean;
  id: string;
  tool: "line" | "ray" | "ruler" | "marker";
  start: Anchor;
  end: Anchor;
  points?: Anchor[];
  label?: string;
};

type Anchor = {
  time: UTCTimestamp;
  price: number;
  logical?: number;
};

type Point = {
  x: number;
  y: number;
  price: number;
  time: UTCTimestamp;
  logical?: number;
};

type RenderDrawing = Omit<Drawing, "start" | "end" | "points"> & {
  start: Point;
  end: Point;
  points?: Point[];
};

type RenderAlert = PriceAlert & {
  y: number;
};

type DrawingDrag = {
  id: string;
  origin: Point;
  drawing: Drawing;
};

type CurrentPriceSegment = {
  color: string;
  endX: number;
  isOffscreen: boolean;
  labelX: number;
  labelText: string;
  labelWidth: number;
  labelY: number;
  price: number;
  showLine: boolean;
  startX: number;
  y: number;
};

type RealtimeDebug = {
  currentSource: "kline" | "rest" | "trade-preview";
  tradeAgeMs?: number | null;
  latencyMs?: number;
  klineAgeMs: number | null;
  renderAgeMs: number;
  symbol: string;
  timeframe: BinanceInterval;
  updatesPerSecond: number;
  wsStatus: "connecting" | "live" | "reconnecting" | "stale";
};

type RenderCrosshair = {
  x: number;
  y: number;
  percent: number;
  time: UTCTimestamp;
};

type PocLevel = {
  price: number;
  volume: number;
  y: number;
};

type StoredDrawing = {
  locked?: boolean;
  id: string;
  tool: "line" | "ray" | "ruler" | "marker";
  start: Anchor;
  end: Anchor;
  points?: Anchor[];
  label?: string;
};

const drawingsStoragePrefix = "screener.chart.drawings.v1";
const alertsStoragePrefix = "screener.chart.alerts.v1";
const chartObjectsSyncEvent = "screener.chart.objects.sync";

type ChartObjectsSyncDetail = {
  source: string;
  symbol: string;
  drawings: StoredDrawing[];
  alerts: PriceAlert[];
};

export function MarketChart({
  symbol,
  className = "h-[460px] w-full",
  interval = "5m",
  historyDepth = "deep",
  drawingTool = "cursor",
  onDrawingToolChange,
  clearObjectsSignal = 0,
  onStatsChange,
  onPlotContextMenu,
  deleteDrawingOnContextMenu = false,
  showCandleLegend = false,
  showPoc = false,
  showWatermark = true,
  theme = "terminal",
  syncCrosshair = null,
  onSyncCrosshairChange = publishCrosshair
}: MarketChartProps) {
  const sharedCrosshair = useSyncedCrosshair();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const latestPriceRef = useRef(0);
  const candlesRef = useRef<MarketCandleData[]>([]);
  const pendingPointRef = useRef<Point | null>(null);
  const toolRef = useRef<Tool>("cursor");
  const drawingDragRef = useRef<DrawingDrag | null>(null);
  const stopRulerTrackingRef = useRef<(() => void) | null>(null);
  const instanceIdRef = useRef(crypto.randomUUID());
  const drawingDomId = useId();
  const objectsSignatureRef = useRef("");
  const clearSignalRef = useRef(clearObjectsSignal);
  const [status, setStatus] = useState<ChartStatus>("loading");
  const [realtimeDebug, setRealtimeDebug] = useState<RealtimeDebug | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const pocCache = useRef<{ key: string; value: PocLevel | null }>({ key: "", value: null });
  const [fixedPocRange, setFixedPocRange] = useState<{ from: number; to: number } | null>(null);
  const drawingHistory = useDrawingHistory<Drawing>();
  const { value: drawings, write: setDrawings, replace: replaceDrawings } = drawingHistory;
  const [selectedDrawing, setSelectedDrawing] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [crosshair, setCrosshair] = useState<{ x: number; y: number; percent: number; time: UTCTimestamp } | null>(null);
  const [draftDrawing, setDraftDrawing] = useState<Drawing | null>(null);
  const [ruler, setRuler] = useState<Drawing | null>(null);
  const [viewportVersion, setViewportVersion] = useState(0);
  const [objectsSymbol, setObjectsSymbol] = useState<string | null>(null);

  useEffect(() => {
    toolRef.current = drawingTool;
    pendingPointRef.current = null;
    setDraftDrawing(null);
  }, [drawingTool]);

  useEffect(() => {
    applyNativeCrosshairMode(chartRef.current, drawingTool === "cursor");
    chartRef.current?.applyOptions({ handleScroll: { pressedMouseMove: drawingTool !== "ruler" } });
  }, [drawingTool]);

  useEffect(() => {
    setCrosshair(null);
    chartRef.current?.clearCrosshairPosition();
  }, [showCandleLegend]);

  useEffect(() => {
    return () => {
      stopRulerTrackingRef.current?.();
      stopRulerTrackingRef.current = null;
    };
  }, []);

  useEffect(() => {
    const savedDrawings = loadStored<StoredDrawing[]>(drawingsStorageKey(symbol));
    const savedAlerts = loadStored<PriceAlert[]>(alertsStorageKey(symbol));
    replaceDrawings(savedDrawings.map(parseDrawing).filter((drawing): drawing is Drawing => drawing !== null));
    setAlerts(savedAlerts.filter(isPriceAlert));
    setObjectsSymbol(symbol);
    pendingPointRef.current = null;
    setDraftDrawing(null);
    setRuler(null);
  }, [symbol, replaceDrawings]);

  useEffect(() => {
    if (objectsSymbol !== symbol) {
      return;
    }
    const storedDrawings = drawings.map(serializeDrawing);
    const signature = JSON.stringify([symbol, storedDrawings, alerts]);
    if (objectsSignatureRef.current === signature) return;
    objectsSignatureRef.current = signature;
    saveStored(drawingsStorageKey(symbol), storedDrawings);
    saveStored(alertsStorageKey(symbol), alerts);
    broadcastChartObjects(instanceIdRef.current, symbol, storedDrawings, alerts);
  }, [alerts, drawings, objectsSymbol, symbol]);

  useEffect(() => {
    const onObjectsSync = (event: Event) => {
      const detail = (event as CustomEvent<ChartObjectsSyncDetail>).detail;
      if (!detail || detail.source === instanceIdRef.current || detail.symbol !== symbol) {
        return;
      }
      const keepActiveInteraction = isChartInteractionActive(toolRef.current, pendingPointRef.current, drawingDragRef.current);
      const nextDrawings = detail.drawings.map(parseDrawing).filter((drawing): drawing is Drawing => drawing !== null);
      const nextAlerts = detail.alerts.filter(isPriceAlert);
      const signature = JSON.stringify([symbol, nextDrawings.map(serializeDrawing), nextAlerts]);
      if (objectsSignatureRef.current === signature) return;
      objectsSignatureRef.current = signature;
      replaceDrawings(nextDrawings);
      setAlerts(nextAlerts);
      setObjectsSymbol(symbol);
      if (!keepActiveInteraction) {
        pendingPointRef.current = null;
        setDraftDrawing(null);
        setRuler(null);
      }
      setViewportVersion((version) => version + 1);
    };

    window.addEventListener(chartObjectsSyncEvent, onObjectsSync);
    return () => window.removeEventListener(chartObjectsSyncEvent, onObjectsSync);
  }, [symbol, replaceDrawings]);

  useEffect(() => {
    if (clearObjectsSignal === clearSignalRef.current) {
      return;
    }
    clearSignalRef.current = clearObjectsSignal;
    setDrawings([]);
    setAlerts([]);
    setObjectsSymbol(symbol);
    pendingPointRef.current = null;
    setDraftDrawing(null);
    setRuler(null);
    toolRef.current = "cursor";
    onDrawingToolChange?.("cursor");
    setViewportVersion((version) => version + 1);
  }, [clearObjectsSignal, onDrawingToolChange, symbol, setDrawings]);

  useLayoutEffect(() => {
    if (!containerRef.current) {
      return;
    }

    const containerElement = containerRef.current;
    const chart: IChartApi = createChart(containerElement, {
      autoSize: true,
      layout: {
        attributionLogo: true,
        background: { color: "#0a0e12" },
        fontFamily: chartFontFamily(containerElement),
        textColor: "#9fb0c0"
      },
      grid: {
        horzLines: { color: "transparent" },
        vertLines: { color: "transparent" }
      },
      crosshair: {
        horzLine: {
          color: "transparent",
          labelVisible: toolRef.current === "cursor",
          visible: toolRef.current === "cursor"
        },
        mode: CrosshairMode.Normal,
        vertLine: {
          labelVisible: false,
          visible: false
        }
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: toolRef.current !== "ruler",
        horzTouchDrag: true,
        vertTouchDrag: true
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true
      },
      rightPriceScale: {
        borderColor: "#202a36",
        autoScale: true,
        minimumWidth: 60,
        ticksVisible: false
      },
      timeScale: {
        borderColor: "#202a36",
        rightOffset: 42,
        fixLeftEdge: false,
        fixRightEdge: false,
        lockVisibleTimeRangeOnResize: true,
        tickMarkFormatter: formatAxisTime
      }
    });
    chartRef.current = chart;
    applyChartTheme(chart, containerElement);

    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#21c782",
      downColor: "#ef4444",
      borderVisible: false,
      wickUpColor: "#21c782",
      wickDownColor: "#ef4444",
      priceLineVisible: false,
      lastValueVisible: false,
      priceLineWidth: 1,
      priceLineColor: "#21c782",
      priceFormat: priceDisplayOptions(1)
    });
    seriesRef.current = series;
    void loadSymbolRules().then(() => {
      if (chartRef.current !== chart) return;
      const tick = symbolTickSize(symbol);
      if (tick) {
        const precision = Math.min(12, Math.max(0, -Math.floor(Math.log10(tick))));
        const format = { type: "price" as const, precision, minMove: tick };
        seriesFormats.set(series, format);
        series.applyOptions({ priceFormat: format });
      }
    }).catch(() => undefined);
    const volumeSeries = chart.addSeries(HistogramSeries, {
      color: "rgba(100, 116, 139, 0.35)",
      priceFormat: {
        type: "volume"
      },
      priceLineVisible: false,
      lastValueVisible: false,
      priceScaleId: ""
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.78,
        bottom: 0
      }
    });
    volumeSeriesRef.current = volumeSeries;

    let cancelled = false;
    const lifetime = new AbortController();
    const request = { signal: lifetime.signal };
    const initialKlines = new Map<number, KlineStreamEvent>();
    let unsubscribeKline: (() => void) | undefined;
    let unsubscribeTrade: (() => void) | undefined;
    let previewFrame: number | undefined;
    let pendingPreview: MarketCandleData | null = null;
    let authoritativeTime = 0;
    let authoritativeClosed = false;
    let confirmedCurrent: MarketCandleData | null = null;
    let receivedAt = 0;
    let latencyMs = 0;
    let recoveryBusy = false;
    let closeCheckTimer: number | undefined;
    let checkedCloseTime = 0;
    let gapStart: number | undefined;
    let lastKlineEventTime = 0;
    let lastStatsAt = 0;
    let olderBusy = false;
    let historyComplete = false;
    let lastKlineAt = 0;
    let lastRenderAt = 0;
    let updateCounter = 0;
    let updatesPerSecond = 0;
    let wsStatus: RealtimeDebug["wsStatus"] = "connecting";
    let currentSource: RealtimeDebug["currentSource"] = "kline";
    let initialHistorySettled = false;
    let historyRetryAt = 0;
    let startupScaleMargins: { top: number; bottom: number } | undefined;
    let followLiveViewport = true;
    let userDetachedViewport = false;
    let manualViewportLockUntil = 0;
    let ignoreViewportChangesUntil = 0;
    const setProgrammaticVisibleRange = (range: { from: number; to: number }) => {
      if (cancelled) return;
      const current = chart.timeScale().getVisibleLogicalRange();
      if (current && Math.abs(Number(current.from) - range.from) < 0.0001 && Math.abs(Number(current.to) - range.to) < 0.0001) return;
      ignoreViewportChangesUntil = Date.now() + 180;
      chart.timeScale().setVisibleLogicalRange(range);
    };
    const detachViewportFromLive = (event: Event) => {
      if (event instanceof PointerEvent && (event.button !== 0 || event.ctrlKey)) return;
      manualViewportLockUntil = Date.now() + 1400;
      userDetachedViewport = true;
      followLiveViewport = false;
      setViewportVersion((version) => version + 1);
    };
    const markViewportChanged = () => {
      setViewportVersion((version) => version + 1);
      if (Date.now() < ignoreViewportChangesUntil) {
        return;
      }
      const range = chart.timeScale().getVisibleLogicalRange();
      const candles = candlesRef.current;
      if (initialHistorySettled && range && Number(range.from) < 100) void loadOlderHistory();
      if (!range || candles.length === 0) {
        return;
      }
      if (Date.now() < manualViewportLockUntil) {
        followLiveViewport = false;
        return;
      }
      if (!userDetachedViewport && isViewportAtLiveEdge(range, candles, interval)) {
        userDetachedViewport = false;
        followLiveViewport = true;
        return;
      }
      followLiveViewport = false;
    };
    containerElement.addEventListener("pointerdown", detachViewportFromLive);
    containerElement.addEventListener("wheel", detachViewportFromLive, { passive: true });
    chart.timeScale().subscribeVisibleLogicalRangeChange(markViewportChanged);

    const pushDebug = () => {
      setRealtimeDebug({
        currentSource,
        tradeAgeMs: getTradeHealth(symbol).lastMessageAt ? Date.now() - getTradeHealth(symbol).lastMessageAt : null,
        latencyMs,
        klineAgeMs: lastKlineAt > 0 ? Date.now() - lastKlineAt : null,
        renderAgeMs: lastRenderAt > 0 ? Date.now() - lastRenderAt : 0,
        symbol,
        timeframe: interval,
        updatesPerSecond,
        wsStatus
      });
    };

    const applyRealtimeCandles = (changed: MarketCandleData[], source: RealtimeDebug["currentSource"]) => {
      if (cancelled || !seriesRef.current || !volumeSeriesRef.current || changed.length === 0) {
        return;
      }
      currentSource = source;
      const previous = candlesRef.current;
      const last = previous.at(-1);
      const fast = changed.length === 1 && last && Number(changed[0].time) >= Number(last.time);
      const replace = !fast && patchKind(previous, changed) === "replace";
      const next = fast ? previous : mergeCandles(previous, changed);
      if (fast) {
        if (Number(changed[0].time) === Number(last.time)) next[next.length - 1] = changed[0];
        else next.push(changed[0]);
      }
      if (replace) {
        const range = chart.timeScale().getVisibleRange();
        applyCandles(next, seriesRef.current, volumeSeriesRef.current, latestPriceRef, interval, onStatsChange);
        if (range && userDetachedViewport) chart.timeScale().setVisibleRange(range);
      } else applyCandlePatch(changed, next, seriesRef.current, volumeSeriesRef.current, latestPriceRef, interval, Date.now() - lastStatsAt >= 250 ? onStatsChange : undefined);
      if (Date.now() - lastStatsAt >= 250) lastStatsAt = Date.now();
      candlesRef.current = next;
      keepLiveViewport(chart, candlesRef.current, interval, followLiveViewport, setProgrammaticVisibleRange);
      lastRenderAt = Date.now();
      latencyMs = receivedAt ? performance.now() - receivedAt : 0;
      updateCounter += 1;
      setStatus("real");
      markViewportChanged();
    };

    const recoverLatestCandles = async (force = false) => {
      if (cancelled || recoveryBusy) {
        return;
      }
      if (!initialHistorySettled) {
        return;
      }
      const stale = lastKlineAt === 0 || Date.now() - lastKlineAt > 15_000;
      if (!stale && !force && gapStart === undefined) {
        return;
      }
      wsStatus = lastKlineAt === 0 ? "connecting" : "stale";
      pushDebug();
      recoveryBusy = true;
      const requestedAt = lastKlineAt;
      try {
        const last = candlesRef.current.at(-1);
        const step = intervalToSeconds(interval) * 1000;
        let cursor = gapStart ?? (last ? Math.max(0, Number(last.time) * 1000 - step * 2) : undefined);
        const recovery: MarketCandleData[] = [];
        const target = Date.now();
        do {
          const chunk = await fetchKlines(symbol, interval, 500, cursor !== undefined ? { startTime: cursor } : undefined, request);
          if (cancelled) return;
          recovery.push(...chunk);
          if (chunk.length < 500) { gapStart = undefined; break; }
          cursor = Number(chunk.at(-1)!.time) * 1000 + step;
          gapStart = cursor < target ? cursor : undefined;
        } while (cursor < target && recovery.length < 10_000);
        if (cancelled || recovery.length === 0) {
          return;
        }
        const streamIsCurrent = lastKlineAt > requestedAt || (lastKlineAt > 0 && Date.now() - lastKlineAt < 15_000);
        const safe = streamIsCurrent ? recovery.filter(bar => Number(bar.time) < authoritativeTime) : recovery;
        receivedAt = performance.now();
        applyRealtimeCandles(safe, "rest");
      } catch {
        if (cancelled) return;
        wsStatus = "stale";
        pushDebug();
      } finally { recoveryBusy = false; }
    };

    const handleKline = (event: KlineStreamEvent) => {
      if (!event.isClosed && (Number(event.candle.time) < authoritativeTime ||
        (Number(event.candle.time) === authoritativeTime && authoritativeClosed))) return;
      const wasStale = lastKlineAt > 0 && event.receiveTime - lastKlineAt > 15_000;
      const before = candlesRef.current.at(-1);
      if (confirmedCurrent && Number(event.candle.time) > authoritativeTime && !authoritativeClosed) {
        // Never carry a trade preview into closed history when the final kline was missed.
        applyRealtimeCandles([confirmedCurrent], "kline");
        gapStart = Number(confirmedCurrent.time) * 1000;
      }
      if (Number(event.candle.time) >= authoritativeTime) confirmedCurrent = event.candle;
      const step = intervalToSeconds(interval);
      if (before && Number(event.candle.time) - Number(before.time) > step) gapStart = (Number(before.time) - step) * 1000;
      lastKlineEventTime = event.eventTime;
      pendingPreview = null;
      authoritativeTime = Math.max(authoritativeTime, Number(event.candle.time));
      if (Number(event.candle.time) === authoritativeTime) authoritativeClosed = event.isClosed;
      lastKlineAt = event.receiveTime;
      receivedAt = performance.now();
      wsStatus = "live";
      applyRealtimeCandles([event.candle], "kline");
      if (event.isClosed && Number(event.candle.time) > checkedCloseTime) {
        checkedCloseTime = Number(event.candle.time);
        if (closeCheckTimer) window.clearTimeout(closeCheckTimer);
        const closedTime = Number(event.candle.time);
        // REST can lag the final kline at the minute boundary, especially in volume.
        const verifyClosed = async (recheck = false) => {
          try {
            const bars = await fetchKlines(symbol, interval, 1, { startTime: closedTime * 1000, endTime: (closedTime + step) * 1000 - 1 }, request);
            if (cancelled) return;
            const closed = bars.find(bar => Number(bar.time) === closedTime);
            if (closed) {
              const differs = (["open", "high", "low", "close", "volume"] as const).some(key => closed[key] !== event.candle[key]);
              if (!differs) return;
              if (!recheck) {
                // Keep the final stream bar while the REST replica settles; retry only mismatches.
                closeCheckTimer = window.setTimeout(() => void verifyClosed(true), 30_000);
                return;
              }
              receivedAt = performance.now();
              applyRealtimeCandles([closed], "rest");
            }
          } catch {
            gapStart = gapStart === undefined ? closedTime * 1000 : Math.min(gapStart, closedTime * 1000);
          }
        };
        closeCheckTimer = window.setTimeout(() => void verifyClosed(), 3000);
      }
      if (wasStale || gapStart !== undefined) void recoverLatestCandles(true);
    };
    const bufferStartupKline = (event: KlineStreamEvent) => {
      const time = Number(event.candle.time);
      if (!event.isClosed && initialKlines.get(time)?.isClosed) return false;
      initialKlines.set(time, event);
      if (initialKlines.size > 32) initialKlines.delete(initialKlines.keys().next().value!);
      return true;
    };

    const paintStartupKline = (event: KlineStreamEvent) => {
      const last = candlesRef.current.at(-1);
      if (last && event.candle.time < last.time) return;
      const candles = [event.candle];
      candlesRef.current = candles;
      if (last?.time === event.candle.time) {
        applyCandlePatch(candles, candles, series, volumeSeries, latestPriceRef, interval);
      } else {
        if (!startupScaleMargins) {
          const scale = chart.priceScale("right");
          startupScaleMargins = { ...scale.options().scaleMargins };
          scale.applyOptions({ scaleMargins: { top: 0.32, bottom: 0.36 } });
        }
        // Use the regular bar spacing even when only the live candle is available.
        applyCandles(candles, series, volumeSeries, latestPriceRef, interval);
        applyInitialViewport(chart, candles, interval, setProgrammaticVisibleRange, true);
      }
      lastRenderAt = Date.now();
      setStatus("preview");
      markViewportChanged();
    };

    const connectKline = () => {
      unsubscribeKline = subscribeKline(symbol, interval, (event) => {
        if (initialHistorySettled) { handleKline(event); return; }
        if (bufferStartupKline(event)) paintStartupKline(event);
      });
      unsubscribeTrade = subscribeTrade(symbol, (event) => {
        if (cancelled || authoritativeClosed || !lastKlineAt || event.eventTime < lastKlineEventTime) return;
        const last = pendingPreview ?? candlesRef.current.at(-1);
        if (!last) return;
        const preview = previewCandle(last, event.price, event.eventTime, intervalToSeconds(interval) * 1000);
        if (!preview) return;
        pendingPreview = preview;
        receivedAt = performance.now();
        if (previewFrame) return;
        previewFrame = requestAnimationFrame(() => {
          previewFrame = undefined;
          if (pendingPreview && !cancelled) applyRealtimeCandles([pendingPreview], "trade-preview");
          pendingPreview = null;
        });
      });
    };

    const applyLoadedHistory = (candles: MarketCandleData[], resetViewport: boolean, state: ChartStatus = "real") => {
      const visibleTime = !resetViewport ? chart.timeScale().getVisibleRange() : null;
      candlesRef.current = candles;
      applyCandles(candles, series, volumeSeries, latestPriceRef, interval, onStatsChange);
      setStatus(state);
      if (resetViewport) {
        userDetachedViewport = false;
        followLiveViewport = true;
        applyInitialViewport(chart, candles, interval, setProgrammaticVisibleRange, true);
      } else if (visibleTime) {
        chart.timeScale().setVisibleRange(visibleTime);
      }
      markViewportChanged();
    };

    const loadOlderHistory = async () => {
      if (cancelled || olderBusy || historyComplete || historyDepth !== "deep" || !candlesRef.current.length) return;
      olderBusy = true;
      try {
        const first = Number(candlesRef.current[0].time);
        const older = await fetchKlines(symbol, interval, 1000, { endTime: first * 1000 - 1 }, request);
        if (cancelled) return;
        historyComplete = older.length < 1000;
        if (older.length) applyLoadedHistory(mergeCandles(older, candlesRef.current), false);
      } catch { /* Leave history visible and retry on the next pan. */ }
      finally { olderBusy = false; }
    };

    const showInitialHistory = (candles: MarketCandleData[], cached = false) => {
      if (cancelled) return;
      const step = intervalToSeconds(interval);
      const restTail = Number(candles.at(-1)?.time ?? 0);
      const buffered = [...initialKlines.values()]
        .filter(event => Number(event.candle.time) >= restTail || event.isClosed)
        .sort((a, b) => Number(a.candle.time) - Number(b.candle.time));
      initialKlines.clear();
      let tail = restTail;
      for (const event of buffered) {
        const time = Number(event.candle.time);
        if (tail && time - tail > step && gapStart === undefined) gapStart = tail * 1000;
        tail = Math.max(time, tail);
      }
      initialHistorySettled = true;
      if (startupScaleMargins) chart.priceScale("right").applyOptions({ scaleMargins: startupScaleMargins });
      // Each chart owns its mutable tail. Never write live or preview candles into the shared REST cache.
      const initial = buffered.length ? mergeCandles(candles, buffered.map(event => event.candle)) : candles.slice();
      applyLoadedHistory(initial, true, cached && !buffered.length ? "cached" : "real");
      const newest = buffered.at(-1);
      if (newest) handleKline(newest);
      else if (gapStart !== undefined) void recoverLatestCandles(true);
    };

    const loadInitialHistory = async () => {
      historyRetryAt = 0;
      try {
        const candles = await fetchKlineHistory(symbol, interval, request);
        if (cancelled) return;
        if (candles.length) { showInitialHistory(candles); return; }
      } catch { if (cancelled) return; }
      historyRetryAt = Date.now() + 15_000;
    };

    latestPriceRef.current = 0;
    setStatus("loading");
    setRealtimeDebug(null);
    const cached = getCachedKlineHistory(symbol, interval);
    const now = Date.now();
    const retained = getRecentKline(symbol, interval);
    const step = intervalToSeconds(interval) * 1000;
    const recent = retained && now < Number(retained.candle.time) * 1000 + step &&
      (!cached || retained.receiveTime >= cached.receivedAt) ? retained : undefined;
    if (recent) bufferStartupKline(recent);
    connectKline();
    if (cached && cached.expiresAt > now) {
      const tailStart = Number(cached.candles.at(-1)!.time) * 1000;
      const tailMayHaveClosed = now >= tailStart + step;
      if (tailMayHaveClosed) gapStart = tailStart;
      showInitialHistory(cached.candles, tailMayHaveClosed || now - cached.receivedAt > 3000);
    } else {
      if (recent) paintStartupKline(recent);
      void loadInitialHistory();
    }
    const recoveryTimer = window.setInterval(() => {
      if (initialHistorySettled) void recoverLatestCandles();
      else if (historyRetryAt && Date.now() >= historyRetryAt) void loadInitialHistory();
    }, 5000);
    const debugTimer = window.setInterval(() => {
      updatesPerSecond = updateCounter;
      updateCounter = 0;
      if (lastKlineAt > 0 && Date.now() - lastKlineAt > 15_000 && wsStatus === "live") {
        wsStatus = "stale";
      }
      const health = getKlineHealth(symbol, interval);
      if (health.status !== "closed") wsStatus = health.status;
      pushDebug();
    }, 1000);
    debugChart("effect:start", { interval, symbol });

    return () => {
      cancelled = true;
      lifetime.abort();
      debugChart("effect:cleanup", { interval, symbol });
      unsubscribeKline?.();
      unsubscribeTrade?.();
      if (previewFrame) cancelAnimationFrame(previewFrame);
      if (closeCheckTimer) window.clearTimeout(closeCheckTimer);
      window.clearInterval(recoveryTimer);
      window.clearInterval(debugTimer);
      containerElement.removeEventListener("pointerdown", detachViewportFromLive);
      containerElement.removeEventListener("wheel", detachViewportFromLive);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(markViewportChanged);
      chartRef.current = null;
      seriesRef.current = null;
      volumeSeriesRef.current = null;
      candlesRef.current = [];
      chart.remove();
    };
  }, [historyDepth, interval, onStatsChange, symbol]);

  useEffect(() => {
    if (!containerRef.current || !chartRef.current) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      if (!containerRef.current || !chartRef.current) {
        return;
      }
      applyChartTheme(chartRef.current, containerRef.current);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [theme]);

  const hasCustomContextMenu = Boolean(onPlotContextMenu || deleteDrawingOnContextMenu);
  const onOverlayClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.ctrlKey && hasCustomContextMenu) return;
    if (!containerRef.current || !chartRef.current || !seriesRef.current) {
      return;
    }

    const rect = containerRef.current.getBoundingClientRect();
    const point = toPointForHitTest(event.clientX - rect.left, event.clientY - rect.top, chartRef.current, seriesRef.current, candlesRef.current, interval);
    if (!point) {
      return;
    }

    if (toolRef.current === "alert") {
      const tick = symbolTickSize(symbol);
      addAlert(tick ? { ...point, price: Math.round(point.price / tick) * tick } : point, latestPriceRef.current, setAlerts);
      toolRef.current = "cursor";
      onDrawingToolChange?.("cursor");
      return;
    }

    if (toolRef.current === "cursor") {
      return;
    }
    if (toolRef.current === "marker" || toolRef.current === "ruler") {
      return;
    }

    if (!pendingPointRef.current) {
      pendingPointRef.current = point;
      setDraftDrawing(createDrawing(toolRef.current, point, point, true));
      return;
    }

    completeDrawing(toolRef.current, pendingPointRef.current, point, setDrawings);
    pendingPointRef.current = null;
    setDraftDrawing(null);
    toolRef.current = "cursor";
    onDrawingToolChange?.("cursor");
  };

  const onChartMouseDownCapture = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.ctrlKey && hasCustomContextMenu) || (event.target instanceof Element && event.target.closest("button, select, input"))) return;
    if (toolRef.current !== "cursor" || event.shiftKey || event.button !== 0 || !containerRef.current || !chartRef.current || !seriesRef.current) {
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    const point = toPointForHitTest(event.clientX - rect.left, event.clientY - rect.top, chartRef.current, seriesRef.current, candlesRef.current, interval);
    if (!point) {
      return;
    }
    const hit = findNearestDrawing(point, chartRef.current, seriesRef.current, candlesRef.current, interval, drawings, 14);
    if (!hit) {
      return;
    }
    setSelectedDrawing(hit.id);
    if (hit.drawing.locked) return;
    drawingHistory.begin();
    event.preventDefault();
    event.stopPropagation();
    drawingDragRef.current = {
      id: hit.id,
      origin: point,
      drawing: hit.drawing
    };
  };

  const onChartMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.ctrlKey && hasCustomContextMenu) || (event.target instanceof Element && event.target.closest("button, select, input"))) return;
    if (!containerRef.current || !chartRef.current || !seriesRef.current) {
      return;
    }
    if (toolRef.current === "marker" && event.button === 0) {
      event.preventDefault();
      const rect = containerRef.current.getBoundingClientRect();
      const point = toPoint(event.clientX - rect.left, event.clientY - rect.top, chartRef.current, seriesRef.current, candlesRef.current, interval);
      if (!point) {
        return;
      }
      pendingPointRef.current = point;
      setDraftDrawing(createMarkerDrawing([point], true));
      return;
    }
    if (event.button !== 1 && !(event.button === 0 && (event.shiftKey || toolRef.current === "ruler"))) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    const rect = containerRef.current.getBoundingClientRect();
    const point = toPoint(event.clientX - rect.left, event.clientY - rect.top, chartRef.current, seriesRef.current, candlesRef.current, interval);
    if (!point) {
      return;
    }

    pendingPointRef.current = point;
    toolRef.current = "ruler";
    setRuler(createDrawing("ruler", point, point, true));
    stopRulerTrackingRef.current?.();
    stopRulerTrackingRef.current = startWindowRulerTracking(
      containerRef,
      chartRef,
      seriesRef,
      candlesRef,
      interval,
      point,
      setRuler,
      () => {
        pendingPointRef.current = null;
        toolRef.current = drawingTool;
        setRuler(null);
        stopRulerTrackingRef.current = null;
      }
    );
  };

  const onChartMouseUp = () => {
    drawingHistory.end();
    if (drawingDragRef.current) {
      drawingDragRef.current = null;
      setViewportVersion((version) => version + 1);
      return;
    }
    if (toolRef.current === "marker") {
      setDraftDrawing((current) => {
        if (current?.tool === "marker" && (current.points?.length ?? 0) > 1) {
          setDrawings((drawings) => [...drawings, { ...current, id: crypto.randomUUID() }]);
        }
        return null;
      });
      pendingPointRef.current = null;
      toolRef.current = "cursor";
      onDrawingToolChange?.("cursor");
      return;
    }
    if (toolRef.current !== "ruler") {
      return;
    }
    stopRulerTrackingRef.current?.();
    stopRulerTrackingRef.current = null;
    pendingPointRef.current = null;
    toolRef.current = drawingTool;
    setRuler(null);
  };

  const onChartMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (containerRef.current && chartRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const x = event.clientX - rect.left;
      if (!isInsidePlotArea(x, chartRef.current)) {
        onSyncCrosshairChange?.(null);
      }
    }
    if (drawingDragRef.current && containerRef.current && chartRef.current && seriesRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const point = toPointForHitTest(event.clientX - rect.left, event.clientY - rect.top, chartRef.current, seriesRef.current, candlesRef.current, interval);
      if (point) {
        event.preventDefault();
        setDrawings((current) => current.map((drawing) => (drawing.id === drawingDragRef.current?.id ? moveDrawing(drawingDragRef.current.drawing, drawingDragRef.current.origin, point) : drawing)));
        setViewportVersion((version) => version + 1);
      }
      return;
    }
    if (toolRef.current === "ruler") {
      return;
    }
    updatePointerState(event, containerRef, chartRef, seriesRef, latestPriceRef, candlesRef, setCrosshair, interval, (point) => {
      if (point) {
        onSyncCrosshairChange?.({
          active: true,
          percent: ((point.price - latestPriceRef.current) / latestPriceRef.current) * 100,
          price: point.price,
          source: instanceIdRef.current,
          symbol,
          time: point.time,
          xRatio: chartRef.current ? clamp(point.x / Math.max(1, chartRef.current.timeScale().width()), 0, 1) : 0
        });
      }
      if (!point) {
        setDraftDrawing(null);
        if (toolRef.current === "ruler") {
          setRuler(null);
        }
        return;
      }

      if (pendingPointRef.current && (toolRef.current === "line" || toolRef.current === "ray")) {
        setDraftDrawing(createDrawing(toolRef.current, pendingPointRef.current, point, true));
      }

      if (pendingPointRef.current && toolRef.current === "marker") {
        setDraftDrawing((current) => appendMarkerPoint(current, point));
      }

      if (pendingPointRef.current && toolRef.current === "ruler") {
        setRuler(createDrawing("ruler", pendingPointRef.current, point, true));
      }
    });
  };

  const onChartContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.target instanceof Element && event.target.closest("button, select, input")) return;
    if (onPlotContextMenu) {
      onPlotContextMenu();
      return;
    }
    if (!containerRef.current || !chartRef.current || !seriesRef.current) {
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    if (deleteDrawingOnContextMenu) {
      const point = toPointForHitTest(event.clientX - rect.left, event.clientY - rect.top, chartRef.current, seriesRef.current, candlesRef.current, interval);
      if (!point) return;
      const hit = findNearestDrawing(point, chartRef.current, seriesRef.current, candlesRef.current, interval, drawings, 10);
      if (!hit || hit.drawing.locked) return;
      setDrawings(current => current.filter(drawing => drawing.id !== hit.id));
      setSelectedDrawing(current => current === hit.id ? null : current);
      return;
    }
    const point = toPoint(event.clientX - rect.left, event.clientY - rect.top, chartRef.current, seriesRef.current, candlesRef.current, interval);
    if (!point) {
      return;
    }
    deleteNearestObject(point, chartRef.current, seriesRef.current, candlesRef.current, interval, drawings.filter(item => !item.locked), alerts, setDrawings, setAlerts, setViewportVersion);
  };

  const renderDrawings = drawings
    .map((drawing) => toRenderDrawing(drawing, chartRef.current, seriesRef.current, candlesRef.current, interval))
    .filter((drawing): drawing is RenderDrawing => drawing !== null);
  const renderDraftDrawing = draftDrawing ? toRenderDrawing(draftDrawing, chartRef.current, seriesRef.current, candlesRef.current, interval) : null;
  const renderRuler = ruler ? toRenderDrawing(ruler, chartRef.current, seriesRef.current, candlesRef.current, interval) : null;
  const renderAlerts = alerts
    .map((alert): RenderAlert | null => {
      const y = seriesRef.current?.priceToCoordinate(alert.price);
      return typeof y === "number" ? { ...alert, y: Number(y) } : null;
    })
    .filter((alert): alert is RenderAlert => alert !== null);
  const currentPriceSegment = status === "cached" ? null : getCurrentPriceSegment(containerRef.current, chartRef.current, seriesRef.current, candlesRef.current);
  const pocRange = chartRef.current?.timeScale().getVisibleLogicalRange();
  const pocLast = candlesRef.current.at(-1);
  const pocKey = JSON.stringify([showPoc, fixedPocRange, pocRange, pocLast, viewportVersion]);
  if (pocCache.current.key !== pocKey) pocCache.current = { key: pocKey, value: showPoc ? getPocLevel(chartRef.current, seriesRef.current, candlesRef.current, fixedPocRange) : null };
  const pocLevel = pocCache.current.value;
  const plotWidth = chartRef.current?.timeScale().width() ?? 0;
  const remoteCrosshair = toRenderSyncCrosshair(syncCrosshair ?? sharedCrosshair, instanceIdRef.current, symbol, chartRef.current, seriesRef.current, candlesRef.current, latestPriceRef.current, interval);
  const visibleCrosshair = crosshair ?? remoteCrosshair;
  const legendCandle = showCandleLegend ? candleAt(candlesRef.current, visibleCrosshair?.time, interval) ?? pocLast : undefined;
  const drawingPrecisionMode = drawingTool !== "cursor" || pendingPointRef.current !== null || draftDrawing !== null || drawingDragRef.current !== null;
  const crosshairStrokeWidth = drawingPrecisionMode ? 0.45 : 0.75;
  const crosshairOpacity = drawingPrecisionMode ? 0.28 : 0.42;
  const drawingClipId = `chart-drawing-clip-${drawingDomId.replace(/:/g, "")}`;
  void viewportVersion;

  return (
    <div
      className={`relative ${className}`}
      data-chart-state={status}
      onAuxClick={(event) => event.preventDefault()}
      onContextMenu={onChartContextMenu}
      onMouseDownCapture={onChartMouseDownCapture}
      onMouseDown={onChartMouseDown}
      onMouseLeave={() => {
        drawingHistory.end();
        drawingDragRef.current = null;
        setCrosshair(null);
        onSyncCrosshairChange?.(null);
        if (toolRef.current === "ruler") {
          return;
        }
        setDraftDrawing(null);
        setRuler(null);
      }}
      onMouseMove={onChartMouseMove}
      onMouseUp={onChartMouseUp}
    >
      <div ref={containerRef} className="h-full w-full" />
      {showWatermark ? (
        <div className="pointer-events-none absolute inset-0 z-[1] flex items-center justify-center overflow-hidden">
          <div className="select-none text-[clamp(28px,4.8vw,82px)] font-light tracking-[0.02em] text-slate-400/[0.055]">
            {symbol}
          </div>
        </div>
      ) : null}
      <div
        className={`absolute inset-0 z-10 ${drawingTool === "cursor" ? "pointer-events-none" : "pointer-events-auto"}`}
        onClick={onOverlayClick}
        style={{ cursor: drawingTool === "cursor" ? "crosshair" : "cell" }}
      >
        <svg className="pointer-events-none h-full w-full" style={{ fontFamily: "var(--font-ui)" }}>
          <defs>
            <clipPath id={drawingClipId}>
              <rect height="100%" width={plotWidth || "100%"} x="0" y="0" />
            </clipPath>
          </defs>
          {visibleCrosshair ? (
            <g>
              <line stroke="#94a3b8" strokeDasharray="3 6" strokeOpacity={crosshairOpacity} strokeWidth={crosshairStrokeWidth} x1={visibleCrosshair.x} x2={visibleCrosshair.x} y1="0" y2="100%" />
              <line stroke="#94a3b8" strokeDasharray="3 6" strokeOpacity={crosshairOpacity} strokeWidth={crosshairStrokeWidth} x1="0" x2={plotWidth || "100%"} y1={visibleCrosshair.y} y2={visibleCrosshair.y} />
              {!drawingPrecisionMode ? (
                <g transform={`translate(${clamp(visibleCrosshair.x + 10, 6, Math.max(6, (plotWidth || 0) - 68))}, ${Math.max(18, visibleCrosshair.y - 10)})`}>
                  <rect fill="var(--overlay-bg)" height="20" opacity="0.94" rx="4" stroke="#475569" strokeOpacity="0.9" width="62" x="0" y="-14" />
                  <text fill="var(--text-main)" fontSize="10" fontWeight="700" x="7" y="0">
                    {formatSignedPercent(visibleCrosshair.percent)}
                  </text>
                </g>
              ) : null}
            </g>
          ) : null}
          {currentPriceSegment ? (
            <g>
              {currentPriceSegment.showLine ? (
                <line
                  data-live-price-line
                  stroke={currentPriceSegment.color}
                  strokeWidth="1"
                  x1={currentPriceSegment.startX}
                  x2={currentPriceSegment.endX}
                  y1={currentPriceSegment.y}
                  y2={currentPriceSegment.y}
                />
              ) : null}
              <g data-live-price-badge transform={`translate(${currentPriceSegment.labelX}, ${currentPriceSegment.labelY})`}>
                <rect
                  fill={currentPriceSegment.color}
                  height="18"
                  opacity="0.95"
                  rx="2"
                  stroke="rgba(2, 6, 23, 0.35)"
                  strokeWidth="0.5"
                  width={currentPriceSegment.labelWidth}
                  x="0"
                  y="-9"
                />
                <text fill="#061014" fontSize="11" fontWeight="700" letterSpacing="0" textAnchor="middle" x={currentPriceSegment.labelWidth / 2} y="4">
                  {currentPriceSegment.labelText}
                </text>
              </g>
            </g>
          ) : null}
          <g clipPath={`url(#${drawingClipId})`}>
            {pocLevel ? (
              <g>
                <line stroke="#f59e0b" strokeOpacity="0.92" strokeWidth="1.5" x1="0" x2={plotWidth || "100%"} y1={pocLevel.y} y2={pocLevel.y} />
                <rect fill="var(--overlay-bg)" height="20" opacity="0.94" rx="4" stroke="#f59e0b" strokeOpacity="0.75" width="104" x="8" y={pocLevel.y - 24} />
                <text fill="var(--annotation-color)" fontSize="11" fontWeight="800" x="16" y={pocLevel.y - 10}>
                  POC ≈ {formatPrice(pocLevel.price)}
                </text>
              </g>
            ) : null}
            {renderDrawings.map((drawing) => (
              <DrawingSvg drawing={drawing} key={drawing.id} />
            ))}
            {renderDraftDrawing ? <DrawingSvg drawing={renderDraftDrawing} draft /> : null}
            {renderRuler ? <DrawingSvg drawing={renderRuler} draft /> : null}
            {renderAlerts.map((alert) => (
              <g key={alert.id}>
                <line stroke={alert.enabled === false ? "#64748b" : alert.triggered ? "#f59e0b" : "#facc15"} strokeDasharray="5 5" x1="0" x2={plotWidth || "100%"} y1={alert.y} y2={alert.y} />
                <rect fill="var(--overlay-bg)" height="18" opacity="0.92" rx="4" stroke="#facc15" strokeOpacity="0.75" width="78" x={Math.max(4, (plotWidth || 0) - 84)} y={alert.y - 22} />
                <text fill="var(--annotation-color)" fontSize="10.5" fontWeight="700" textAnchor="end" x={Math.max(4, (plotWidth || 0) - 10)} y={alert.y - 9}>
                  {formatPrice(alert.price)}
                </text>
              </g>
            ))}
          </g>
        </svg>
        {visibleCrosshair ? (
          <div
            className="pointer-events-none absolute bottom-1 z-20 rounded border border-slate-600/80 bg-[var(--overlay-bg)] px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-300 shadow-sm"
            style={{ left: clamp(visibleCrosshair.x - 52, 4, Math.max(4, (plotWidth || 0) - 142)) }}
          >
            {formatHoverTime(visibleCrosshair.time)}
          </div>
        ) : null}
      </div>
      {legendCandle && <CandleLegend candle={legendCandle} />}
      {showPoc && <select aria-label="Диапазон приближенного POC" className={`absolute left-24 z-20 h-6 rounded border border-line bg-panel px-1 text-[10px] text-slate-300 ${showCandleLegend ? "top-8" : "top-2"}`} value={fixedPocRange ? "fixed" : "visible"} onChange={event => {
        const range = chartRef.current?.timeScale().getVisibleRange();
        setFixedPocRange(event.target.value === "fixed" && range ? { from: Number(range.from), to: Number(range.to) } : null);
      }}><option value="visible">POC ≈ · видимый</option><option value="fixed">POC ≈ · закрепленный</option></select>}
      <DrawingControls drawings={drawings} selected={selectedDrawing} onSelect={setSelectedDrawing} raisedLegend={showCandleLegend}
        onChange={next => setDrawings(current => current.map(item => item.id === next.id ? next : item))}
        onDelete={id => setDrawings(current => current.filter(item => item.id !== id))}
        undo={drawingHistory.undo} redo={drawingHistory.redo} canUndo={drawingHistory.canUndo} canRedo={drawingHistory.canRedo} />
      <button type="button" aria-label="Диагностика подключения" aria-expanded={showDebug} onClick={() => setShowDebug(value => !value)} className="absolute right-2 top-2 z-20 h-5 rounded border border-line/60 bg-panel/90 px-1.5 text-[9px] text-slate-400 hover:text-slate-100">
        {status === "real" && realtimeDebug?.tradeAgeMs != null && realtimeDebug.tradeAgeMs < 5000 && realtimeDebug.wsStatus === "live" ? "Live preview" : realtimeStatusLabel(status, realtimeDebug)}
      </button>
      {showDebug && <div className="pointer-events-none absolute right-2 top-10 z-20 rounded border border-line/60 bg-panel px-2 py-1 text-[10px] leading-4 text-slate-300">
        {realtimeDebug ? (
          <>
          <div>{realtimeDebug.symbol} {realtimeDebug.timeframe} {realtimeDebug.wsStatus}</div>
          <div>src {realtimeDebug.currentSource} upd/s {realtimeDebug.updatesPerSecond}</div>
          <div>k {formatAge(realtimeDebug.klineAgeMs)} r {realtimeDebug.renderAgeMs}ms</div>
          <div>trade {formatAge(realtimeDebug.tradeAgeMs ?? null)} · chart {Math.round(realtimeDebug.latencyMs ?? 0)}ms</div>
          </>
        ) : (
          <>
            <div>{symbol} {interval} engine pending</div>
            <div>waiting history/ws</div>
            <div>src - upd/s 0</div>
            <div>lat -</div>
          </>
        )}
      </div>}
    </div>
  );
}

function DrawingSvg({ draft = false, drawing }: { draft?: boolean; drawing: RenderDrawing }) {
  if (drawing.tool === "marker") {
    const points = drawing.points ?? [];
    if (points.length < 2) {
      return null;
    }
    return (
      <polyline
        data-drawing-id={draft ? undefined : drawing.id}
        fill="none"
        opacity={draft ? 0.75 : 1}
        points={points.map((point) => `${point.x},${point.y}`).join(" ")}
        stroke="#facc15"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    );
  }

  const line = drawing.tool === "line" ? extendLine(drawing.start, drawing.end) : null;
  const startX = line?.startX ?? drawing.start.x;
  const startY = line?.startY ?? drawing.start.y;
  const endX = line?.endX ?? (drawing.tool === "ray" ? extendRayX() : drawing.end.x);
  const endY = line?.endY ?? (drawing.tool === "ray" ? drawing.start.y : drawing.end.y);
  const color = drawing.tool === "ruler" ? "var(--annotation-color)" : "var(--drawing-color)";
  const labelX = drawing.tool === "ruler" ? drawing.start.x + 12 : (drawing.start.x + drawing.end.x) / 2 + 8;
  const labelY = drawing.tool === "ruler" ? (drawing.start.y + drawing.end.y) / 2 : (drawing.start.y + drawing.end.y) / 2 - 8;
  const labelWidth = Math.max(drawing.tool === "ruler" ? 84 : 72, (drawing.label?.length ?? 0) * 7 + 18);

  return (
    <g data-drawing-id={draft ? undefined : drawing.id}>
      <line
        opacity={draft ? 0.75 : 1}
        stroke={color}
        strokeDasharray={draft && drawing.tool !== "ruler" ? "4 4" : undefined}
        strokeWidth={drawing.tool === "ruler" ? "2" : "1.5"}
        x1={startX}
        x2={endX}
        y1={startY}
        y2={endY}
      />
      {drawing.tool === "ruler" ? (
        <>
          <line opacity="0.36" stroke={color} strokeDasharray="3 5" strokeWidth="1" x1={drawing.start.x - 9} x2={drawing.start.x + 9} y1={drawing.start.y} y2={drawing.start.y} />
          <line opacity="0.36" stroke={color} strokeDasharray="3 5" strokeWidth="1" x1={drawing.end.x - 9} x2={drawing.end.x + 9} y1={drawing.end.y} y2={drawing.end.y} />
          <circle cx={drawing.start.x} cy={drawing.start.y} fill="var(--overlay-bg)" r="3" stroke={color} strokeWidth="1.5" />
          <circle cx={drawing.end.x} cy={drawing.end.y} fill="var(--overlay-bg)" r="3" stroke={color} strokeWidth="1.5" />
        </>
      ) : null}
      {drawing.label ? (
        <g>
          <rect fill="var(--overlay-bg)" height="24" opacity="0.98" rx="5" stroke={color} strokeOpacity="0.95" width={labelWidth} x={labelX - 8} y={labelY - 16} />
          <text fill={color} fontSize={drawing.tool === "ruler" ? "12" : "12"} fontWeight={drawing.tool === "ruler" ? "900" : "800"} x={labelX} y={labelY}>
            {drawing.label}
          </text>
        </g>
      ) : null}
    </g>
  );
}

function applyCandles(
  candles: MarketCandleData[],
  series: ISeriesApi<"Candlestick">,
  volumeSeries: ISeriesApi<"Histogram">,
  latestPriceRef: RefObject<number>,
  interval: BinanceInterval,
  onStatsChange?: (stats: ChartStats) => void
) {
  series.setData(candles);
  volumeSeries.setData(candles.map(toVolumePoint));
  const latest = candles[candles.length - 1];
  const currentPrice = latest?.close ?? 0;
  const previousPrice = latestPriceRef.current || candles[candles.length - 2]?.close || currentPrice;
  applyCurrentPricePresentation(series, currentPrice, previousPrice);
  latestPriceRef.current = currentPrice;
  onStatsChange?.({
    currentPrice,
    natr514: interval === "5m" ? calculateNatr(candles, 14, currentPrice) : undefined
  });
}

function applyCandlePatch(
  changedCandles: MarketCandleData[],
  allCandles: MarketCandleData[],
  series: ISeriesApi<"Candlestick">,
  volumeSeries: ISeriesApi<"Histogram">,
  latestPriceRef: RefObject<number>,
  interval: BinanceInterval,
  onStatsChange?: (stats: ChartStats) => void
) {
  if (allCandles.length === 0) {
    return;
  }
  if (changedCandles.length === 0) {
    applyCandles(allCandles, series, volumeSeries, latestPriceRef, interval, onStatsChange);
    return;
  }

  for (const candle of [...changedCandles].sort((a, b) => Number(a.time) - Number(b.time))) {
    const historical = Number(candle.time) < Number(allCandles.at(-1)?.time ?? candle.time);
    series.update(candle, historical);
    volumeSeries.update(toVolumePoint(candle), historical);
  }

  const latest = allCandles[allCandles.length - 1];
  const currentPrice = latest?.close ?? 0;
  const previousPrice = latestPriceRef.current || allCandles[allCandles.length - 2]?.close || currentPrice;
  applyCurrentPricePresentation(series, currentPrice, previousPrice);
  latestPriceRef.current = currentPrice;
  onStatsChange?.({
    currentPrice,
    natr514: interval === "5m" ? calculateNatr(allCandles, 14, currentPrice) : undefined
  });
}

function mergeCandles(current: MarketCandleData[], incoming: MarketCandleData[]): MarketCandleData[] {
  return mergeHistory(current, incoming);
}

function toVolumePoint(candle: MarketCandleData): HistogramData<UTCTimestamp> {
  return {
    time: candle.time,
    value: candle.volume ?? 0,
    color: candle.close >= candle.open ? "rgba(33, 199, 130, 0.38)" : "rgba(239, 68, 68, 0.38)"
  };
}

const appliedFormats = new WeakMap<ISeriesApi<"Candlestick">, string>();
const seriesFormats = new WeakMap<ISeriesApi<"Candlestick">, { type: "price"; precision: number; minMove: number }>();

function applyCurrentPricePresentation(series: ISeriesApi<"Candlestick">, currentPrice: number, previousPrice: number) {
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) {
    return;
  }

  const format = seriesFormats.get(series) ?? priceDisplayOptions(currentPrice);
  const key = `${format.precision}:${format.minMove}`;
  if (appliedFormats.get(series) === key) return;
  appliedFormats.set(series, key);
  series.applyOptions({
    priceLineVisible: false,
    lastValueVisible: false,
    priceLineWidth: 1,
    priceLineColor: currentPrice >= previousPrice ? "#00e676" : "#ff1744",
    priceFormat: format
  });
}

function applyChartTheme(chart: IChartApi, element: HTMLElement) {
  const themeColors = getChartThemeColors(element);
  chart.applyOptions({
    layout: {
      attributionLogo: true,
      background: { color: themeColors.surface },
      fontFamily: chartFontFamily(element),
      textColor: themeColors.text
    },
    rightPriceScale: {
      borderColor: themeColors.line,
      minimumWidth: 60,
      ticksVisible: false
    },
    timeScale: {
      borderColor: themeColors.line
    }
  });
}

function applyNativeCrosshairMode(chart: IChartApi | null, visible: boolean) {
  if (!chart) {
    return;
  }
  chart.applyOptions({
    crosshair: {
      horzLine: {
        // Keep the price-axis label; our overlay draws the crosshair itself.
        color: "transparent",
        labelVisible: visible,
        visible
      },
      mode: CrosshairMode.Normal,
      vertLine: {
        labelVisible: false,
        visible: false
      }
    }
  });
}

function chartFontFamily(element: HTMLElement): string {
  const font = getComputedStyle(element).getPropertyValue("--font-ui").trim();
  return font || "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
}

function applyInitialViewport(
  chart: IChartApi,
  candles: MarketCandleData[],
  interval: BinanceInterval,
  setVisibleRange?: (range: { from: number; to: number }) => void,
  immediate = false
) {
  if (candles.length === 0) {
    chart.timeScale().fitContent();
    return;
  }

  const visibleBars = initialVisibleBars(interval);
  const rightSpaceBars = Math.max(34, Math.round(visibleBars * 0.22));
  const lastIndex = candles.length - 1;
  // Keep the same scale as the live view when the window is still filling in.
  const from = lastIndex - Math.min(visibleBars, Math.max(candles.length, 500)) + 1;
  const to = lastIndex + rightSpaceBars;

  const position = () => {
    if (setVisibleRange) {
      setVisibleRange({ from, to });
      return;
    }
    chart.timeScale().setVisibleLogicalRange({ from, to });
  };
  if (immediate) position();
  else window.requestAnimationFrame(position);
}

function keepLiveViewport(
  chart: IChartApi,
  candles: MarketCandleData[],
  interval: BinanceInterval,
  followLiveViewport: boolean,
  setVisibleRange?: (range: { from: number; to: number }) => void
) {
  if (candles.length === 0) {
    return;
  }
  if (!followLiveViewport) {
    return;
  }

  const range = chart.timeScale().getVisibleLogicalRange();
  if (!range) {
    applyInitialViewport(chart, candles, interval, setVisibleRange);
    return;
  }

  const lastIndex = candles.length - 1;
  const visibleWidth = Math.max(30, Number(range.to) - Number(range.from));
  const rightSpaceBars = Math.max(34, Math.round(initialVisibleBars(interval) * 0.22));
  if (!isViewportAtLiveEdge(range, candles, interval)) {
    return;
  }

  const to = lastIndex + rightSpaceBars;
  const from = to - visibleWidth;
  if (setVisibleRange) {
    setVisibleRange({ from, to });
    return;
  }
  chart.timeScale().setVisibleLogicalRange({ from, to });
}

function isViewportAtLiveEdge(range: { from: unknown; to: unknown }, candles: MarketCandleData[], interval: BinanceInterval): boolean {
  if (candles.length === 0) {
    return false;
  }
  const lastIndex = candles.length - 1;
  const rightSpaceBars = Math.max(34, Math.round(initialVisibleBars(interval) * 0.22));
  return Number(range.to) >= lastIndex + Math.max(8, rightSpaceBars * 0.55);
}

function initialVisibleBars(interval: BinanceInterval): number {
  const table: Record<BinanceInterval, number> = {
    "1m": 260,
    "3m": 260,
    "5m": 300,
    "15m": 260,
    "30m": 240,
    "1h": 720,
    "2h": 220,
    "4h": 220,
    "1d": 900,
    "1w": 220
  };
  return table[interval];
}

function getCurrentPriceSegment(
  container: HTMLDivElement | null,
  chart: IChartApi | null,
  series: ISeriesApi<"Candlestick"> | null,
  candles: MarketCandleData[]
): CurrentPriceSegment | null {
  if (!container || !chart || !series || candles.length === 0) {
    return null;
  }

  const latest = candles[candles.length - 1];
  const previous = candles[candles.length - 2];
  const rawStartX = chart.timeScale().timeToCoordinate(latest.time);
  const plotEndX = Math.max(0, chart.timeScale().width());
  const labelX = plotEndX + 1;
  const labelWidth = container.clientWidth - labelX - 2;
  if (labelWidth < 1) return null;
  const endX = plotEndX;
  const y = series.priceToCoordinate(latest.close);
  if (typeof y !== "number") {
    return null;
  }
  const paneHeight = container.clientHeight || 1;
  const isPriceOffscreen = y < 0 || y > paneHeight;
  const isTimeOffscreen = typeof rawStartX !== "number" || rawStartX < 0 || rawStartX > endX;
  const labelY = clamp(y, 10, paneHeight - 10);
  const startX = typeof rawStartX === "number" ? clamp(rawStartX, 0, endX) : endX;
  const offscreenPrefix = isPriceOffscreen ? (y < 0 ? "▲ " : "▼ ") : "";
  const labelText = `${offscreenPrefix}${series.priceFormatter().format(latest.close)}`;

  return {
    color: latest.close >= (previous?.close ?? latest.open) ? "#00e676" : "#ff1744",
    endX,
    isOffscreen: isPriceOffscreen || isTimeOffscreen,
    labelX,
    labelText,
    labelWidth,
    labelY,
    price: latest.close,
    showLine: !isPriceOffscreen && !isTimeOffscreen && startX < endX - 4,
    startX,
    y
  };
}

function getPocLevel(chart: IChartApi | null, series: ISeriesApi<"Candlestick"> | null, candles: MarketCandleData[], fixedRange: { from: number; to: number } | null = null): PocLevel | null {
  if (!chart || !series || candles.length === 0) {
    return null;
  }

  const visibleRange = chart.timeScale().getVisibleLogicalRange();
  const from = visibleRange ? Math.max(0, Math.floor(Number(visibleRange.from))) : Math.max(0, candles.length - 240);
  const to = visibleRange ? Math.min(candles.length - 1, Math.ceil(Number(visibleRange.to))) : candles.length - 1;
  const visibleCandles = (fixedRange ? candles.filter(bar => Number(bar.time) >= fixedRange.from && Number(bar.time) <= fixedRange.to) : candles.slice(from, to + 1)).filter((candle) => Number.isFinite(candle.high) && Number.isFinite(candle.low) && (candle.volume ?? 0) > 0);
  if (visibleCandles.length === 0) {
    return null;
  }

  const low = Math.min(...visibleCandles.map((candle) => candle.low));
  const high = Math.max(...visibleCandles.map((candle) => candle.high));
  if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low) {
    return null;
  }

  const binsCount = Math.min(120, Math.max(32, Math.round(visibleCandles.length * 0.8)));
  const step = (high - low) / binsCount;
  const bins = Array.from({ length: binsCount }, () => 0);

  for (const candle of visibleCandles) {
    const volume = candle.volume ?? 0;
    const candleLow = Math.min(candle.low, candle.high);
    const candleHigh = Math.max(candle.low, candle.high);
    if (candleHigh <= candleLow) {
      const index = clamp(Math.floor((candle.close - low) / step), 0, binsCount - 1);
      bins[index] += volume;
      continue;
    }

    const start = clamp(Math.floor((candleLow - low) / step), 0, binsCount - 1);
    const end = clamp(Math.floor((candleHigh - low) / step), 0, binsCount - 1);
    const spread = end - start + 1;
    const volumePerBin = volume / spread;
    for (let index = start; index <= end; index += 1) {
      bins[index] += volumePerBin;
    }
  }

  let pocIndex = 0;
  for (let index = 1; index < bins.length; index += 1) {
    if (bins[index] > bins[pocIndex]) {
      pocIndex = index;
    }
  }

  const price = low + step * (pocIndex + 0.5);
  const y = series.priceToCoordinate(price);
  return typeof y === "number" ? { price, volume: bins[pocIndex], y } : null;
}

function priceDisplayOptions(price: number) {
  const precision = price >= 1000 ? 2 : price >= 10 ? 3 : price >= 1 ? 4 : price >= 0.01 ? 5 : 8;
  return {
    type: "price" as const,
    precision,
    minMove: 10 ** -precision
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function debugChart(event: string, payload: Record<string, unknown>) {
  console.debug(`[market-chart] ${event}`, payload);
}

type ChartStatus = "loading" | "cached" | "preview" | "real";

function realtimeStatusLabel(status: ChartStatus, debug: RealtimeDebug | null): string {
  if (status === "loading") return "Загрузка";
  if (status === "preview") return "Live · загрузка истории";
  if (status === "cached") return "Ожидание цены";
  if (!debug || debug.wsStatus === "connecting") return "Подключение";
  if (debug.wsStatus === "reconnecting") {
    return "Reconnecting";
  }
  if (debug.wsStatus === "stale") {
    return "Stale";
  }
  if (debug.currentSource === "rest") {
    return "REST recovery";
  }
  return "Live";
}

function formatAge(value: number | null): string {
  return value === null ? "-" : `${Math.max(0, Math.round(value))}ms`;
}

function updatePointerState(
  event: MouseEvent<HTMLDivElement>,
  containerRef: RefObject<HTMLDivElement | null>,
  chartRef: RefObject<IChartApi | null>,
  seriesRef: RefObject<ISeriesApi<"Candlestick"> | null>,
  latestPriceRef: RefObject<number>,
  candlesRef: RefObject<MarketCandleData[]>,
  setCrosshair: (value: { x: number; y: number; percent: number; time: UTCTimestamp } | null) => void,
  interval: BinanceInterval,
  onPoint: (point: Point | null) => void
) {
  if (!containerRef.current || !chartRef.current || !seriesRef.current || latestPriceRef.current <= 0) {
    setCrosshair(null);
    onPoint(null);
    return;
  }

  const rect = containerRef.current.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const point = toPoint(x, y, chartRef.current, seriesRef.current, candlesRef.current, interval);
  if (!point) {
    setCrosshair(null);
    onPoint(null);
    return;
  }

  setCrosshair({
    x,
    y,
    percent: ((point.price - latestPriceRef.current) / latestPriceRef.current) * 100,
    time: point.time
  });
  onPoint(point);
}

function startWindowRulerTracking(
  containerRef: RefObject<HTMLDivElement | null>,
  chartRef: RefObject<IChartApi | null>,
  seriesRef: RefObject<ISeriesApi<"Candlestick"> | null>,
  candlesRef: RefObject<MarketCandleData[]>,
  interval: BinanceInterval,
  startPoint: Point,
  setRuler: Dispatch<SetStateAction<Drawing | null>>,
  onDone: () => void
): () => void {
  const update = (clientX: number, clientY: number) => {
    if (!containerRef.current || !chartRef.current || !seriesRef.current) {
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    const point = toPoint(clientX - rect.left, clientY - rect.top, chartRef.current, seriesRef.current, candlesRef.current, interval);
    if (point) {
      setRuler(createDrawing("ruler", startPoint, point, true));
    }
  };

  const onMove = (event: globalThis.MouseEvent) => {
    event.preventDefault();
    update(event.clientX, event.clientY);
  };
  const onUp = (event: globalThis.MouseEvent) => {
    event.preventDefault();
    cleanup();
    onDone();
  };
  const cleanup = () => {
    window.removeEventListener("mousemove", onMove, true);
    window.removeEventListener("mouseup", onUp, true);
  };

  window.addEventListener("mousemove", onMove, true);
  window.addEventListener("mouseup", onUp, true);
  return cleanup;
}

function toRenderSyncCrosshair(
  syncCrosshair: ChartSyncCrosshair | null,
  instanceId: string,
  symbol: string,
  chart: IChartApi | null,
  series: ISeriesApi<"Candlestick"> | null,
  candles: MarketCandleData[],
  latestPrice: number,
  interval: BinanceInterval
): RenderCrosshair | null {
  if (!syncCrosshair?.active || syncCrosshair.source === instanceId || syncCrosshair.symbol !== symbol || !chart || !series || latestPrice <= 0) {
    return null;
  }
  const plotWidth = chart.timeScale().width();
  const projected = timeToCrosshairCoordinate(syncCrosshair.time, chart, candles, interval);
  const y = series.priceToCoordinate(syncCrosshair.price);
  if (!projected || typeof y !== "number") {
    return null;
  }
  if (!Number.isFinite(projected.x) || projected.x < 0 || projected.x > plotWidth) {
    return null;
  }
  return {
    x: projected.x,
    y,
    percent: syncCrosshair.percent,
    time: syncCrosshair.time
  };
}

function timeToCrosshairCoordinate(
  time: UTCTimestamp,
  chart: IChartApi,
  candles: MarketCandleData[],
  interval: BinanceInterval
): { x: number; logical: number } | null {
  const exactX = chart.timeScale().timeToCoordinate(time);
  if (typeof exactX === "number") {
    const exactLogical = chart.timeScale().coordinateToLogical(exactX);
    return typeof exactLogical === "number" ? { x: exactX, logical: exactLogical } : { x: exactX, logical: 0 };
  }

  const bucketTime = bucketTimeForInterval(time, interval);
  const bucketX = chart.timeScale().timeToCoordinate(bucketTime);
  if (typeof bucketX !== "number") {
    return null;
  }
  const logical = chart.timeScale().coordinateToLogical(bucketX);
  const visibleRange = chart.timeScale().getVisibleLogicalRange();
  if (
    visibleRange &&
    typeof logical === "number" &&
    (logical < Number(visibleRange.from) || logical > Number(visibleRange.to))
  ) {
    return null;
  }
  return { x: bucketX, logical: typeof logical === "number" ? logical : 0 };
}

function toPoint(x: number, y: number, chart: IChartApi, series: ISeriesApi<"Candlestick">, candles: MarketCandleData[] = [], interval: BinanceInterval): Point | null {
  if (!isInsidePlotArea(x, chart)) {
    return null;
  }
  const price = series.coordinateToPrice(y);
  const time = coordinateToUsableTime(x, chart, candles, interval);
  if (typeof price !== "number" || typeof time !== "number") {
    return null;
  }
  return { x, y, price, time: time as UTCTimestamp, logical: logicalAtCoordinate(x, chart) };
}

function toPointForHitTest(x: number, y: number, chart: IChartApi, series: ISeriesApi<"Candlestick">, candles: MarketCandleData[] = [], interval: BinanceInterval): Point | null {
  if (!isInsidePlotArea(x, chart)) {
    return null;
  }
  const price = series.coordinateToPrice(y);
  const time = coordinateToUsableTime(x, chart, candles, interval);
  if (typeof price !== "number") {
    return null;
  }
  return {
    x,
    y,
    price,
    time: (typeof time === "number" ? time : candles[candles.length - 1]?.time ?? 0) as UTCTimestamp,
    logical: logicalAtCoordinate(x, chart)
  };
}

function coordinateToUsableTime(x: number, chart: IChartApi, candles: MarketCandleData[], interval: BinanceInterval): UTCTimestamp | null {
  if (candles.length === 0) {
    const exactTime = chart.timeScale().coordinateToTime(x);
    return typeof exactTime === "number" ? (exactTime as UTCTimestamp) : null;
  }

  const width = Math.max(1, chart.timeScale().width());
  if (x <= 0) {
    return candles[0].time as UTCTimestamp;
  }

  const projectedTime = projectedTimeAtCoordinate(x, chart, candles, interval);
  if (projectedTime) {
    return projectedTime;
  }

  const exactTime = chart.timeScale().coordinateToTime(x);
  if (typeof exactTime === "number") {
    return exactTime as UTCTimestamp;
  }

  for (let offset = 4; offset <= 160; offset += 4) {
    const left = chart.timeScale().coordinateToTime(Math.max(0, x - offset));
    if (typeof left === "number") {
      return left as UTCTimestamp;
    }
    const right = chart.timeScale().coordinateToTime(Math.min(width, x + offset));
    if (typeof right === "number") {
      return right as UTCTimestamp;
    }
  }

  return x < width / 2 ? (candles[0].time as UTCTimestamp) : (candles[candles.length - 1].time as UTCTimestamp);
}

function projectedTimeAtCoordinate(x: number, chart: IChartApi, candles: MarketCandleData[], interval: BinanceInterval): UTCTimestamp | null {
  if (candles.length === 0) {
    return null;
  }
  const logical = logicalAtCoordinate(x, chart);
  if (typeof logical !== "number" || !Number.isFinite(logical)) {
    return candles[candles.length - 1].time as UTCTimestamp;
  }
  return timeForLogical(logical, candles, interval);
}

function timeForLogical(logical: number, candles: MarketCandleData[], interval: BinanceInterval): UTCTimestamp | null {
  if (candles.length === 0 || !Number.isFinite(logical)) {
    return null;
  }

  const lastIndex = candles.length - 1;
  const step = intervalToSeconds(interval);
  if (logical <= 0) {
    return Math.max(0, Number(candles[0].time) + logical * step) as UTCTimestamp;
  }
  if (logical >= lastIndex) {
    return (Number(candles[lastIndex].time) + (logical - lastIndex) * step) as UTCTimestamp;
  }

  const leftIndex = Math.floor(logical);
  const rightIndex = Math.min(lastIndex, leftIndex + 1);
  const leftTime = Number(candles[leftIndex]?.time);
  const rightTime = Number(candles[rightIndex]?.time);
  if (!Number.isFinite(leftTime) || !Number.isFinite(rightTime)) {
    return null;
  }
  const fraction = logical - leftIndex;
  return (leftTime + (rightTime - leftTime) * fraction) as UTCTimestamp;
}

function isInsidePlotArea(x: number, chart: IChartApi): boolean {
  return x >= 0 && x <= Math.max(1, chart.timeScale().width());
}

function intervalToSeconds(interval: BinanceInterval): number {
  const table: Record<BinanceInterval, number> = {
    "1m": 60,
    "3m": 180,
    "5m": 300,
    "15m": 900,
    "30m": 1800,
    "1h": 3600,
    "2h": 7200,
    "4h": 14400,
    "1d": 86400,
    "1w": 604800
  };
  return table[interval];
}

function formatAxisTime(time: UTCTimestamp | { year: number; month: number; day: number }): string {
  if (typeof time !== "number") {
    return "00:00";
  }
  const date = new Date(Number(time) * 1000);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function formatHoverTime(time: UTCTimestamp): string {
  const date = new Date(Number(time) * 1000);
  return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}.${date.getFullYear()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function logicalAtCoordinate(x: number, chart: IChartApi): number | undefined {
  const logical = chart.timeScale().coordinateToLogical(x);
  if (typeof logical === "number" && Number.isFinite(logical)) {
    return Number(logical);
  }

  const range = chart.timeScale().getVisibleLogicalRange();
  const width = chart.timeScale().width();
  if (!range || width <= 0) {
    return undefined;
  }

  const from = Number(range.from);
  const to = Number(range.to);
  if (!Number.isFinite(from) || !Number.isFinite(to)) {
    return undefined;
  }

  return from + (x / width) * (to - from);
}

function addAlert(point: Point, currentPrice: number, setAlerts: Dispatch<SetStateAction<PriceAlert[]>>) {
  ensureNotificationPermission();
  setAlerts((current) => [
    ...current,
    {
      id: crypto.randomUUID(),
      price: point.price,
      direction: point.price >= currentPrice ? "above" : "below",
      triggered: false,
      enabled: true,
      createdAt: Date.now()
    }
  ]);
}

function completeDrawing(tool: Tool, start: Point, end: Point, setDrawings: Dispatch<SetStateAction<Drawing[]>>) {
  if (tool === "cursor" || tool === "alert" || tool === "ruler" || tool === "marker") {
    return;
  }

  setDrawings((current) => [...current, createDrawing(tool, start, end)]);
}

function createDrawing(tool: "line" | "ray" | "ruler", start: Point, rawEnd: Point, draft = false): Drawing {
  const endPoint =
    tool === "ray"
      ? { ...rawEnd, y: start.y, price: start.price }
      : tool === "ruler"
        ? { ...rawEnd, x: start.x, time: start.time, logical: start.logical }
        : rawEnd;
  const changePercent = start.price > 0 ? ((endPoint.price - start.price) / start.price) * 100 : 0;
  const label = tool === "ruler" && start.price > 0 ? formatSignedPercent(changePercent) : undefined;

  return {
    id: draft ? "draft" : crypto.randomUUID(),
    tool,
    start: pointToAnchor(start),
    end: pointToAnchor(endPoint),
    label
  };
}

function createMarkerDrawing(points: Point[], draft = false): Drawing {
  const first = points[0];
  const last = points[points.length - 1] ?? first;
  return {
    id: draft ? "draft" : crypto.randomUUID(),
    tool: "marker",
    start: pointToAnchor(first),
    end: pointToAnchor(last),
    points: points.map(pointToAnchor)
  };
}

function appendMarkerPoint(current: Drawing | null, point: Point): Drawing | null {
  if (!current || current.tool !== "marker") {
    return current;
  }
  const points = current.points ?? [];
  const last = points[points.length - 1];
  if (last && Math.abs(Number(last.time) - Number(point.time)) < 1 && Math.abs(last.price - point.price) < point.price * 0.00005) {
    return current;
  }
  const nextPoints = [...points, pointToAnchor(point)];
  return {
    ...current,
    end: pointToAnchor(point),
    points: nextPoints
  };
}

function pointToAnchor(point: Point): Anchor {
  return {
    time: point.time,
    price: point.price,
    logical: point.logical
  };
}

function toRenderDrawing(
  drawing: Drawing,
  chart: IChartApi | null,
  series: ISeriesApi<"Candlestick"> | null,
  candles: MarketCandleData[] = [],
  interval: BinanceInterval = "5m"
): RenderDrawing | null {
  if (!chart || !series) {
    return null;
  }
  if (drawing.tool === "line") {
    const line = toRenderExactLine(drawing, chart, series, candles, interval);
    if (line) {
      return line;
    }
  }

  const start = anchorToPoint(drawing.start, chart, series, candles, interval);
  const end = anchorToPoint(drawing.end, chart, series, candles, interval);
  if (!start || !end) {
    return null;
  }
  return {
    ...drawing,
    start,
    end,
    points: drawing.points
      ?.map((point) => anchorToPoint(point, chart, series, candles, interval))
      .filter((point): point is Point => point !== null)
  };
}

function toRenderExactLine(
  drawing: Drawing,
  chart: IChartApi,
  series: ISeriesApi<"Candlestick">,
  candles: MarketCandleData[],
  interval: BinanceInterval
): RenderDrawing | null {
  const start = anchorToExactPoint(drawing.start, chart, series, candles, interval);
  const end = anchorToExactPoint(drawing.end, chart, series, candles, interval);
  if (!start || !end || Math.abs(end.x - start.x) < 0.001) {
    return null;
  }
  return {
    id: drawing.id,
    label: drawing.label,
    start,
    end,
    tool: "line"
  };
}

function anchorToExactPoint(anchor: Anchor, chart: IChartApi, series: ISeriesApi<"Candlestick">, candles: MarketCandleData[], interval: BinanceInterval): Point | null {
  const logical = logicalForAbsoluteTime(anchor.time, candles, interval);
  if (typeof logical !== "number") {
    return null;
  }
  const x = chart.timeScale().logicalToCoordinate(logical as Logical);
  const y = series.priceToCoordinate(anchor.price);
  if (typeof x !== "number" || typeof y !== "number") {
    return null;
  }
  return {
    x,
    y,
    price: anchor.price,
    time: anchor.time,
    logical
  };
}

function anchorToPoint(anchor: Anchor, chart: IChartApi, series: ISeriesApi<"Candlestick">, candles: MarketCandleData[], interval: BinanceInterval): Point | null {
  const projected = timeToCoordinateForInterval(anchor.time, chart, candles, interval);
  const y = series.priceToCoordinate(anchor.price);
  if (!projected || typeof y !== "number") {
    return null;
  }
  return {
    x: projected.x,
    y,
    price: anchor.price,
    time: projected.time,
    logical: projected.logical ?? anchor.logical
  };
}

function timeToCoordinateForInterval(
  time: UTCTimestamp,
  chart: IChartApi,
  candles: MarketCandleData[],
  interval: BinanceInterval
): { x: number; time: UTCTimestamp; logical?: number } | null {
  const exactX = chart.timeScale().timeToCoordinate(time);
  if (typeof exactX === "number") {
    return { x: exactX, time, logical: logicalAtCoordinate(exactX, chart) };
  }

  const interpolatedLogical = logicalForTimeInCandles(time, candles, interval);
  if (typeof interpolatedLogical === "number") {
    const interpolatedX = chart.timeScale().logicalToCoordinate(interpolatedLogical as Logical);
    if (typeof interpolatedX === "number") {
      return { x: interpolatedX, time, logical: interpolatedLogical };
    }
  }

  const bucketTime = bucketTimeForInterval(time, interval);
  const bucketX = chart.timeScale().timeToCoordinate(bucketTime);
  if (typeof bucketX === "number") {
    return { x: bucketX, time: bucketTime, logical: logicalAtCoordinate(bucketX, chart) };
  }

  if (candles.length === 0) {
    return null;
  }

  const first = candles[0];
  const last = candles[candles.length - 1];
  const step = intervalToSeconds(interval);
  if (Number(time) > Number(last.time)) {
    const lastX = chart.timeScale().timeToCoordinate(last.time);
    const lastLogical = candles.length - 1;
    const offset = (Number(time) - Number(last.time)) / step;
    const projectedLogical = lastLogical + Math.max(0, offset);
    const projectedX = chart.timeScale().logicalToCoordinate(projectedLogical as Logical) ?? (typeof lastX === "number" ? lastX : null);
    return typeof projectedX === "number" ? { x: projectedX, time, logical: projectedLogical } : null;
  }

  if (Number(time) < Number(first.time)) {
    const offset = (Number(time) - Number(first.time)) / step;
    const projectedLogical = offset;
    const projectedX = chart.timeScale().logicalToCoordinate(projectedLogical as Logical);
    return typeof projectedX === "number" ? { x: projectedX, time, logical: projectedLogical } : null;
  }

  const nearest = nearestCandleTime(bucketTime, candles) ?? nearestCandleTime(time, candles);
  const nearestX = nearest ? chart.timeScale().timeToCoordinate(nearest) : null;
  return typeof nearestX === "number" && nearest ? { x: nearestX, time: nearest, logical: logicalAtCoordinate(nearestX, chart) } : null;
}

function bucketTimeForInterval(time: UTCTimestamp, interval: BinanceInterval): UTCTimestamp {
  const step = intervalToSeconds(interval);
  return (Math.floor(Number(time) / step) * step) as UTCTimestamp;
}

function logicalForTimeInCandles(time: UTCTimestamp, candles: MarketCandleData[], interval: BinanceInterval): number | null {
  if (candles.length === 0) {
    return null;
  }

  const target = Number(time);
  const step = intervalToSeconds(interval);
  const first = Number(candles[0].time);
  const last = Number(candles[candles.length - 1].time);
  if (target < first || target > last + step) {
    return null;
  }

  let low = 0;
  let high = candles.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const midTime = Number(candles[mid].time);
    const nextTime = mid < candles.length - 1 ? Number(candles[mid + 1].time) : midTime + step;
    if (target >= midTime && target < nextTime) {
      const width = Math.max(1, nextTime - midTime);
      return mid + clamp((target - midTime) / width, 0, 0.999);
    }
    if (target < midTime) {
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  return null;
}

function logicalForAbsoluteTime(time: UTCTimestamp, candles: MarketCandleData[], interval: BinanceInterval): number | null {
  if (candles.length === 0) {
    return null;
  }

  const target = Number(time);
  const step = intervalToSeconds(interval);
  const first = Number(candles[0].time);
  const lastIndex = candles.length - 1;
  const last = Number(candles[lastIndex].time);
  if (!Number.isFinite(target) || !Number.isFinite(first) || !Number.isFinite(last) || step <= 0) {
    return null;
  }

  if (target <= first) {
    return (target - first) / step;
  }
  if (target >= last) {
    return lastIndex + (target - last) / step;
  }

  let low = 0;
  let high = lastIndex;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const midTime = Number(candles[mid].time);
    const nextTime = mid < lastIndex ? Number(candles[mid + 1].time) : midTime + step;
    if (target >= midTime && target < nextTime) {
      const width = Math.max(1, nextTime - midTime);
      return mid + (target - midTime) / width;
    }
    if (target < midTime) {
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  return null;
}

function nearestCandleTime(target: UTCTimestamp, candles: MarketCandleData[]): UTCTimestamp | null {
  if (candles.length === 0) {
    return null;
  }

  let nearest = candles[0].time as UTCTimestamp;
  let nearestDistance = Math.abs(Number(nearest) - Number(target));
  for (const candle of candles) {
    const distance = Math.abs(Number(candle.time) - Number(target));
    if (distance < nearestDistance) {
      nearest = candle.time as UTCTimestamp;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function deleteNearestObject(
  point: Point,
  chart: IChartApi,
  series: ISeriesApi<"Candlestick">,
  candles: MarketCandleData[],
  interval: BinanceInterval,
  drawings: Drawing[],
  alerts: PriceAlert[],
  setDrawings: Dispatch<SetStateAction<Drawing[]>>,
  setAlerts: Dispatch<SetStateAction<PriceAlert[]>>,
  setViewportVersion: Dispatch<SetStateAction<number>>
) {
  const renderedDrawings = drawings
    .map((drawing) => toRenderDrawing(drawing, chart, series, candles, interval))
    .filter((drawing): drawing is RenderDrawing => drawing !== null);
  const candidates = [
    ...renderedDrawings.map((drawing) => ({
      id: drawing.id,
      type: "drawing" as const,
      distance: distanceToDrawing(point, drawing)
    })),
    ...alerts.map((alert) => ({
      id: alert.id,
      type: "alert" as const,
      distance: Math.abs((series.priceToCoordinate(alert.price) ?? Number.POSITIVE_INFINITY) - point.y)
    }))
  ].sort((a, b) => a.distance - b.distance);

  const nearest = candidates[0];
  if (!nearest || nearest.distance > 24) {
    return;
  }

  if (nearest.type === "drawing") {
    setDrawings((current) => current.filter((drawing) => drawing.id !== nearest.id));
  } else {
    setAlerts((current) => current.filter((alert) => alert.id !== nearest.id));
  }
  setViewportVersion((version) => version + 1);
}

function findNearestDrawing(
  point: Point,
  chart: IChartApi,
  series: ISeriesApi<"Candlestick">,
  candles: MarketCandleData[],
  interval: BinanceInterval,
  drawings: Drawing[],
  maxDistance: number
): { id: string; drawing: Drawing } | null {
  const candidates = drawings
    .map((drawing) => {
      const rendered = toRenderDrawing(drawing, chart, series, candles, interval);
      return rendered
        ? {
            id: drawing.id,
            drawing,
            distance: distanceToDrawing(point, rendered)
          }
        : null;
    })
    .filter((candidate): candidate is { id: string; drawing: Drawing; distance: number } => candidate !== null)
    .sort((a, b) => a.distance - b.distance);
  const nearest = candidates[0];
  return nearest && nearest.distance <= maxDistance ? { id: nearest.id, drawing: nearest.drawing } : null;
}

function moveDrawing(drawing: Drawing, origin: Point, target: Point): Drawing {
  const timeDelta = Number(target.time) - Number(origin.time);
  const priceDelta = target.price - origin.price;
  const logicalDelta =
    typeof target.logical === "number" && typeof origin.logical === "number" ? target.logical - origin.logical : undefined;
  return {
    ...drawing,
    start: moveAnchor(drawing.start, timeDelta, priceDelta, logicalDelta),
    end: moveAnchor(drawing.end, timeDelta, priceDelta, logicalDelta),
    points: drawing.points?.map((point) => moveAnchor(point, timeDelta, priceDelta, logicalDelta))
  };
}

function moveAnchor(anchor: Anchor, timeDelta: number, priceDelta: number, logicalDelta?: number): Anchor {
  return {
    time: Math.max(0, Number(anchor.time) + timeDelta) as UTCTimestamp,
    price: Math.max(0, anchor.price + priceDelta),
    logical: typeof anchor.logical === "number" && typeof logicalDelta === "number" ? anchor.logical + logicalDelta : anchor.logical
  };
}

function distanceToDrawing(point: Point, drawing: RenderDrawing): number {
  if (drawing.tool === "ray") {
    return point.x >= drawing.start.x - 24 ? Math.abs(point.y - drawing.start.y) : Number.POSITIVE_INFINITY;
  }
  if (drawing.tool === "line") {
    return distanceToInfiniteLine(point.x, point.y, drawing.start.x, drawing.start.y, drawing.end.x, drawing.end.y);
  }
  if (drawing.tool === "marker") {
    const points = drawing.points ?? [];
    if (points.length < 2) {
      return Number.POSITIVE_INFINITY;
    }
    let nearest = Number.POSITIVE_INFINITY;
    for (let index = 1; index < points.length; index += 1) {
      nearest = Math.min(nearest, distanceToSegment(point.x, point.y, points[index - 1].x, points[index - 1].y, points[index].x, points[index].y));
    }
    return nearest;
  }
  return distanceToSegment(point.x, point.y, drawing.start.x, drawing.start.y, drawing.end.x, drawing.end.y);
}

function distanceToInfiniteLine(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) {
    return Math.hypot(px - x1, py - y1);
  }
  return Math.abs(dy * px - dx * py + x2 * y1 - y2 * x1) / Math.hypot(dx, dy);
}

function distanceToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) {
    return Math.hypot(px - x1, py - y1);
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function isChartInteractionActive(tool: Tool, pendingPoint: Point | null, drawingDrag: DrawingDrag | null): boolean {
  return Boolean(drawingDrag || pendingPoint || tool === "ruler" || tool === "line" || tool === "ray" || tool === "marker");
}

function getChartThemeColors(element: HTMLElement): { surface: string; line: string; text: string } {
  const styles = window.getComputedStyle(element);
  const surface = cssRgb(styles.getPropertyValue("--color-surface"), "#0f1419");
  const line = cssRgb(styles.getPropertyValue("--color-line"), "#26313d");
  const text = styles.getPropertyValue("--chart-text").trim() || "#9fb0c0";
  return {
    surface,
    line,
    text
  };
}

function cssRgb(value: string, fallback: string): string {
  const parts = value.trim().split(/\s+/).map(Number);
  return parts.length >= 3 && parts.every((part) => Number.isFinite(part)) ? `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})` : fallback;
}

function drawingsStorageKey(symbol: string): string {
  return `${drawingsStoragePrefix}.${symbol}`;
}

function alertsStorageKey(symbol: string): string {
  return `${alertsStoragePrefix}.${symbol}`;
}

function serializeDrawing(drawing: Drawing): StoredDrawing {
  return drawing;
}

function parseDrawing(value: StoredDrawing): Drawing | null {
  if (
    !value ||
    (value.tool !== "line" && value.tool !== "ray" && value.tool !== "ruler" && value.tool !== "marker") ||
    !isAnchor(value.start) ||
    !isAnchor(value.end)
  ) {
    return null;
  }
  return {
    id: typeof value.id === "string" ? value.id : crypto.randomUUID(),
    tool: value.tool,
    locked: value.locked === true,
    start: value.start,
    end: value.end,
    points: Array.isArray(value.points) ? value.points.filter(isAnchor) : undefined,
    label: typeof value.label === "string" ? value.label : undefined
  };
}

function isAnchor(value: unknown): value is Anchor {
  const candidate = value as Partial<Anchor>;
  return (
    !!value &&
    typeof candidate.price === "number" &&
    Number.isFinite(candidate.price) &&
    typeof candidate.time === "number" &&
    Number.isFinite(candidate.time) &&
    (candidate.logical === undefined || (typeof candidate.logical === "number" && Number.isFinite(candidate.logical)))
  );
}

function loadStored<T>(key: string): T {
  if (typeof window === "undefined") {
    return [] as T;
  }
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : ([] as T);
  } catch {
    return [] as T;
  }
}

function saveStored<T>(key: string, value: T) {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(key, JSON.stringify(value));
}

function broadcastChartObjects(source: string, symbol: string, drawings: StoredDrawing[], alerts: PriceAlert[]) {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(
    new CustomEvent<ChartObjectsSyncDetail>(chartObjectsSyncEvent, {
      detail: {
        source,
        symbol,
        drawings,
        alerts
      }
    })
  );
}

function extendRayX(): number {
  return 4000;
}

function extendLine(start: Point, end: Point): { startX: number; startY: number; endX: number; endY: number } {
  const leftX = -4000;
  const rightX = 4000;
  const dx = end.x - start.x;
  if (dx === 0) {
    return {
      startX: start.x,
      startY: -4000,
      endX: start.x,
      endY: 4000
    };
  }
  const slope = (end.y - start.y) / dx;
  return {
    startX: leftX,
    startY: start.y + slope * (leftX - start.x),
    endX: rightX,
    endY: start.y + slope * (rightX - start.x)
  };
}

const compactPrice = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const precisePrice = new Intl.NumberFormat("en-US", { maximumFractionDigits: 8 });
const candleVolumeFormat = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

function formatPrice(value: number): string {
  return (Math.abs(value) >= 100 ? compactPrice : precisePrice).format(value);
}

function candleAt(candles: MarketCandleData[], time: UTCTimestamp | undefined, interval: BinanceInterval): MarketCandleData | undefined {
  if (time === undefined) return undefined;
  let low = 0;
  let high = candles.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (candles[mid].time <= time) low = mid + 1;
    else high = mid;
  }
  const candidate = candles[low - 1];
  return candidate && time - candidate.time < intervalToSeconds(interval) ? candidate : undefined;
}

function CandleLegend({ candle }: { candle: MarketCandleData }) {
  return <div aria-label="Данные свечи" className="pointer-events-none absolute left-2 right-28 top-2 z-10 flex h-5 items-center gap-2 overflow-hidden whitespace-nowrap text-[10px] tabular-nums text-slate-400 sm:gap-3 sm:text-[11px]">
    <span><abbr className="no-underline" title="Открытие">O</abbr> <span className="text-slate-200">{formatPrice(candle.open)}</span></span>
    <span className="candle-legend-secondary"><abbr className="no-underline" title="Максимум">H</abbr> <span className="text-slate-200">{formatPrice(candle.high)}</span></span>
    <span className="candle-legend-secondary"><abbr className="no-underline" title="Минимум">L</abbr> <span className="text-slate-200">{formatPrice(candle.low)}</span></span>
    <span><abbr className="no-underline" title="Закрытие">C</abbr> <span className={candle.close >= candle.open ? "text-emerald-300" : "text-red-300"}>{formatPrice(candle.close)}</span></span>
    {candle.volume != null && <span className="candle-legend-secondary"><abbr className="no-underline" title="Объём в базовом активе">V</abbr> <span className="text-slate-200">{candleVolumeFormat.format(candle.volume)}</span></span>}
  </div>;
}

function formatSignedPercent(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function ensureNotificationPermission() {
  if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "default") {
    return;
  }
  void Notification.requestPermission();
}
