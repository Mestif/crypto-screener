"use client";

import { publishCrosshair } from "@/store/crosshair-store";
import { subscribeTrade } from "@/lib/realtime/stream-manager";
import { usePathname, useRouter } from "next/navigation";
import { AlertStack } from "@/components/workspace/alert-stack";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, Dispatch, MouseEvent as ReactMouseEvent, SetStateAction } from "react";
import type { ChartSyncCrosshair } from "@/components/market-chart";
import { AlertManager, type AlertHistoryEntry } from "@/components/workspace/alert-manager";
import { isStoredPriceAlert, shouldTriggerPriceAlert, type StoredPriceAlert } from "@/lib/price-alerts";
import { ChartTile } from "@/components/workspace/chart-tile";
import { CoinList } from "@/components/workspace/coin-list";
import { type PriceAlertEvent } from "@/components/workspace/price-alert-toasts";
import { QuickSearch } from "@/components/workspace/quick-search";
import { TopToolbar, type AlertSound, type ScreenerTheme } from "@/components/workspace/top-toolbar";
import { useMarketStream } from "@/hooks/use-market-stream";
import { type PriceImpulseEvent, useMajorMinuteCandleAlerts, usePriceImpulseAlerts } from "@/hooks/use-price-impulse-alerts";
import { notifyAppAlert, postNativeStatusBar } from "@/lib/alert-notifications";
import { fetchKlineHistory, type BinanceInterval, type HistoryDepth } from "@/lib/binance";
import type { MarketSnapshot } from "@/lib/markets";
import { defaultTelegramSettings, formatTelegramImpulseAlert, formatTelegramPriceAlert, normalizeTelegramSettings, sendTelegramAlert, type TelegramSettings } from "@/lib/telegram-alerts";
import { useMarketStore } from "@/store/market-store";

const layoutStorageKey = "screener.workspace.layout.v1";
const favoritesStorageKey = "screener.workspace.favorites.v1";
const chartAlertsStoragePrefix = "screener.chart.alerts.v1";
const chartDrawingsStoragePrefix = "screener.chart.drawings.v1";
const chartObjectsSyncEvent = "screener.chart.objects.sync";
const chartPriceAlertEvent = "screener.chart.price-alert.triggered";
const compactQuoteVolume = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const minCoinListWidth = 324;
const maxCoinListWidth = 420;
function loadEvents<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(data) ? data.filter(event => event && typeof event.symbol === "string" && typeof event.id === "string") : [];
  } catch { return []; }
}
type SortKey = "change24h" | "natr" | "volume24h" | "tradeCount";
type FocusedChart = { symbol: string; interval: BinanceInterval; tile: number | null };

export function ScalpWorkspace() {
  const pathname = usePathname();
  const router = useRouter();
  const isHome = pathname === "/";
  const [savedLayout] = useState(loadLayout);
  const handledPriceAlertsRef = useRef<Map<string, number>>(new Map());
  const gridSize = 2;
  const [page, setPage] = useState(0);
  const [minVolume, setMinVolume] = useState(() => savedLayout.minVolume);
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const closeAlertManager = useCallback(() => setAlertsOpen(false), []);
  const [searchOpen, setSearchOpen] = useState(false);
  const [focusedChart, setFocusedChart] = useState<FocusedChart | null>(null);
  const chartReturnFocus = useRef<HTMLElement | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(() => savedLayout.selectedSymbol);
  const [sortBy, setSortBy] = useState<SortKey>(() => savedLayout.sortBy);
  const [coinOrder, setCoinOrder] = useState<string[]>(() => savedLayout.coinOrder);
  const [chartIntervals, setChartIntervals] = useState<BinanceInterval[]>(() => savedLayout.chartIntervals);
  const [coinListWidth, setCoinListWidth] = useState(() => savedLayout.coinListWidth);
  const [theme, setTheme] = useState<ScreenerTheme>(() => savedLayout.theme);
  const [chartCount, setChartCount] = useState(() => savedLayout.chartCount);
  const [alertSound, setAlertSound] = useState<AlertSound>(() => savedLayout.alertSound);
  const [impulseEnabled, setImpulseEnabled] = useState(() => savedLayout.impulseEnabled);
  const [impulseThreshold, setImpulseThreshold] = useState(() => savedLayout.impulseThreshold);
  const [majorImpulseEnabled, setMajorImpulseEnabled] = useState(() => savedLayout.majorImpulseEnabled);
  const [showWatermark, setShowWatermark] = useState(() => savedLayout.showWatermark);
  const [telegramSettings, setTelegramSettings] = useState<TelegramSettings>(() => savedLayout.telegramSettings);
  const [priceImpulseEvents, setPriceImpulseEvents] = useState<PriceImpulseEvent[]>(() => loadEvents<PriceImpulseEvent>("screener.events.impulse"));
  const [priceAlertEvents, setPriceAlertEvents] = useState<PriceAlertEvent[]>(() => loadEvents<PriceAlertEvent>("screener.events.price"));
  const [alertHistory, setAlertHistory] = useState<AlertHistoryEntry[]>(loadAlertHistory);
  useEffect(() => { localStorage.setItem("screener.events.impulse", JSON.stringify(priceImpulseEvents)); }, [priceImpulseEvents]);
  useEffect(() => { localStorage.setItem("screener.events.price", JSON.stringify(priceAlertEvents)); }, [priceAlertEvents]);
  useEffect(() => { localStorage.setItem("screener.alert.history.v1", JSON.stringify(alertHistory)); }, [alertHistory]);
  useEffect(() => { localStorage.removeItem("screener.agent.settings.v1"); }, []);
  const syncCrosshair: ChartSyncCrosshair | null = null;
  const preloadRef = useRef<{ symbol: string; timer: number; controller: AbortController } | null>(null);
  const menuBarCandleRef = useRef<Record<"BTC" | "ETH" | "SOL", MenuBarCandleState>>({
    BTC: emptyMenuBarCandleState(),
    ETH: emptyMenuBarCandleState(),
    SOL: emptyMenuBarCandleState()
  });
  const historyDepth: HistoryDepth = "deep";
  const refreshMs = 100;

  useMarketStream();

  const handleSyncCrosshairChange = publishCrosshair;
  const cancelPreload = useCallback((symbol?: string) => {
    const preload = preloadRef.current;
    if (!preload || (symbol && preload.symbol !== symbol)) return;
    window.clearTimeout(preload.timer);
    preload.controller.abort();
    preloadRef.current = null;
  }, []);
  useEffect(() => () => cancelPreload(), [cancelPreload, chartIntervals, isHome]);

  const snapshots = useMarketStore((state) => state.snapshots);
  const demoMode = useMarketStore((state) => state.demoMode);
  const connectionState = useMarketStore((state) => state.connectionState);

  const toggleFavoriteSymbol = useCallback((symbol: string) => toggleFavorite(symbol, setFavorites), []);
  const selectSymbol = useCallback((symbol: string) => {
    if (preloadRef.current?.symbol !== symbol) cancelPreload();
    setSelectedSymbol(symbol);
  }, [cancelPreload]);
  const openSymbol = (symbol: string) => { setFocusedChart(null); selectSymbol(symbol); if (!isHome) router.push("/"); };
  const volumeFiltered = useMemo(() => {
    return snapshots.filter((snapshot) => snapshot.volume24h >= minVolume);
  }, [minVolume, snapshots]);

  const baseFiltered = useMemo(() => {
    return volumeFiltered.filter((snapshot) => !watchlistOnly || favorites.includes(snapshot.symbol));
  }, [favorites, volumeFiltered, watchlistOnly]);

  const filtered = useMemo(() => orderSnapshots(baseFiltered, coinOrder), [baseFiltered, coinOrder]);

  const perPage = gridSize * gridSize;
  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, pages - 1);
  const selectedSnapshot = snapshots.find((snapshot) => snapshot.symbol === selectedSymbol) ?? filtered[0] ?? null;
  const visible = selectedSnapshot
    ? chartIntervals.slice(0, chartCount).map((interval) => ({ interval, snapshot: selectedSnapshot }))
    : filtered.slice(safePage * perPage, safePage * perPage + perPage).map((snapshot) => ({ interval: "5m" as BinanceInterval, snapshot }));
  const previewSnapshot = focusedChart?.tile === null ? snapshots.find(item => item.symbol === focusedChart.symbol) : undefined;
  const chartExpanded = focusedChart !== null && (previewSnapshot != null || visible[focusedChart.tile ?? -1]?.snapshot.symbol === focusedChart.symbol);
  const expandChart = useCallback((symbol: string, interval: BinanceInterval, tile: number | null, trigger: HTMLElement | null) => {
    cancelPreload();
    publishCrosshair(null);
    chartReturnFocus.current = trigger;
    setFocusedChart({ symbol, interval, tile });
  }, [cancelPreload]);
  const closeExpandedChart = useCallback(() => {
    setFocusedChart(null);
    publishCrosshair(null);
    chartReturnFocus.current?.focus({ preventScroll: true });
  }, []);
  const setExpandedInterval = (interval: BinanceInterval) => setFocusedChart(current => current && { ...current, interval });
  useEffect(() => { if (!isHome) setFocusedChart(null); }, [isHome]);

  const selectedTicker = selectedSnapshot?.symbol;
  const primaryInterval = chartIntervals[0];
  const openWatchlistChart = useCallback((symbol: string, trigger: HTMLButtonElement) => {
    expandChart(symbol, primaryInterval ?? "1m", symbol === selectedTicker ? 0 : null, trigger);
  }, [expandChart, primaryInterval, selectedTicker]);
  const preloadSymbolHistory = useCallback((symbol: string) => {
    if (preloadRef.current?.symbol === symbol) return;
    cancelPreload();
    if (symbol === selectedTicker || !primaryInterval) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchKlineHistory(symbol, primaryInterval, { signal: controller.signal, prefetch: true }).catch(() => undefined).finally(() => {
        if (preloadRef.current?.controller === controller) preloadRef.current = null;
      });
    }, 180);
    preloadRef.current = { symbol, controller, timer };
  }, [cancelPreload, primaryInterval, selectedTicker]);
  const handlePriceImpulse = useCallback(
    (event: PriceImpulseEvent) => {
      setPriceImpulseEvents((current) => [event, ...current.filter((item) => item.id !== event.id)]);
      const isMajor = event.title === "BTC/ETH 1m импульс";
      setAlertHistory(current => appendAlertHistory(current, { kind: isMajor ? "major" : "impulse", event }));
      sendTelegramAlert(
        telegramSettings,
        isMajor ? "major" : "impulse",
        formatTelegramImpulseAlert({
          changePercent: event.changePercent,
          detectedAt: event.detectedAt,
          direction: event.direction,
          endPrice: event.endPrice,
          major: isMajor,
          startPrice: event.startPrice,
          symbol: event.symbol
        })
      );
    },
    [telegramSettings]
  );
  const handlePriceAlert = useCallback(
    (event: PriceAlertEvent) => {
      const now = Date.now();
      const dedupeKey = priceAlertDedupeKey(event);
      for (const [key, timestamp] of handledPriceAlertsRef.current) {
        if (now - timestamp > 120_000) {
          handledPriceAlertsRef.current.delete(key);
        }
      }
      if (handledPriceAlertsRef.current.has(dedupeKey)) {
        return;
      }
      handledPriceAlertsRef.current.set(dedupeKey, now);
      notifyAppAlert({
        title: "Ценовой алерт",
        body: `${event.symbol} пересек ${formatPrice(event.price)}`
      });
      setPriceAlertEvents((current) => [event, ...current.filter((item) => priceAlertDedupeKey(item) !== dedupeKey)]);
      setAlertHistory(current => appendAlertHistory(current, { kind: "price", event }));
      sendTelegramAlert(telegramSettings, "price", formatTelegramPriceAlert(event));
    },
    [telegramSettings]
  );

  useEffect(() => {
    const subscriptions = new Map<string, () => void>();
    const reconcile = () => {
      const wanted = new Set<string>();
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)!;
        if (key.startsWith(`${chartAlertsStoragePrefix}.`) && loadStoredPriceAlerts(key).some(alert => alert.enabled !== false)) wanted.add(key.slice(chartAlertsStoragePrefix.length + 1));
      }
      for (const [symbol, stop] of subscriptions) if (!wanted.has(symbol)) { stop(); subscriptions.delete(symbol); }
      for (const symbol of wanted) if (!subscriptions.has(symbol)) subscriptions.set(symbol, subscribeTrade(symbol, trade => {
        for (const event of collectTriggeredPriceAlerts([{ symbol, price: trade.price }])) handlePriceAlert(event);
      }));
    };
    reconcile();
    window.addEventListener(chartObjectsSyncEvent, reconcile);
    window.addEventListener("storage", reconcile);
    return () => { subscriptions.forEach(stop => stop()); window.removeEventListener(chartObjectsSyncEvent, reconcile); window.removeEventListener("storage", reconcile); };
  }, [handlePriceAlert]);

  usePriceImpulseAlerts({
    enabled: impulseEnabled,
    snapshots: volumeFiltered,
    thresholdPercent: impulseThreshold,
    onImpulse: handlePriceImpulse
  });

  useMajorMinuteCandleAlerts({
    enabled: majorImpulseEnabled,
    snapshots,
    thresholdPercent: 1,
    onImpulse: handlePriceImpulse
  });

  useEffect(() => {
    const fired = collectTriggeredPriceAlerts(snapshots);
    if (fired.length === 0) {
      return;
    }
    for (const event of fired) {
      handlePriceAlert(event);
    }
  }, [handlePriceAlert, snapshots]);

  useEffect(() => {
    const onPriceAlert = (event: Event) => {
      const detail = (event as CustomEvent<PriceAlertEvent>).detail;
      if (!isPriceAlertEvent(detail)) {
        return;
      }
      handlePriceAlert(detail);
    };
    window.addEventListener(chartPriceAlertEvent, onPriceAlert);
    return () => window.removeEventListener(chartPriceAlertEvent, onPriceAlert);
  }, [handlePriceAlert]);

  useEffect(() => {
    const latestAlert = priceImpulseEvents[0];
    const btcPrice = snapshots.find((snapshot) => snapshot.symbol === "BTCUSDT")?.price;
    const ethPrice = snapshots.find((snapshot) => snapshot.symbol === "ETHUSDT")?.price;
    const solPrice = snapshots.find((snapshot) => snapshot.symbol === "SOLUSDT")?.price;
    const candleBucket = Math.floor(Date.now() / 300_000);
    const candleState = menuBarCandleRef.current;
    const btcStatus = formatMenuBarStatusPrice(btcPrice, candleState.BTC, candleBucket);
    const ethStatus = formatMenuBarStatusPrice(ethPrice, candleState.ETH, candleBucket);
    const solStatus = formatMenuBarStatusPrice(solPrice, candleState.SOL, candleBucket);
    postNativeStatusBar({
      prices: {
        BTC: btcStatus,
        ETH: ethStatus,
        SOL: solStatus
      },
      alert: latestAlert ? `${latestAlert.symbol} ${formatSignedPercent(latestAlert.changePercent)}` : null
    });
  }, [priceImpulseEvents, snapshots]);

  useLayoutEffect(() => {
    document.body.dataset.theme = theme;
  }, [theme]);

  useLayoutEffect(() => {
    document.body.dataset.font = "system";
  }, []);

  const handleThemeChange = useCallback((nextTheme: ScreenerTheme) => {
    document.body.dataset.theme = nextTheme;
    setTheme(nextTheme);
  }, []);

  useEffect(() => {
    window.localStorage.setItem("screener.alert.sound.v1", alertSound);
  }, [alertSound]);

  useEffect(() => {
    if (safePage !== page) {
      setPage(safePage);
    }
  }, [page, safePage]);

  useEffect(() => {
    setCoinOrder((current) => {
      if (baseFiltered.length === 0) {
        return current;
      }
      if (current.length === 0) {
        return sortSnapshots(baseFiltered, sortBy).map((snapshot) => snapshot.symbol);
      }
      const available = new Set(baseFiltered.map((snapshot) => snapshot.symbol));
      const preserved = current.filter((symbol) => available.has(symbol));
      const preservedSet = new Set(preserved);
      const appended = baseFiltered.map((snapshot) => snapshot.symbol).filter((symbol) => !preservedSet.has(symbol));
      const nextOrder = [...preserved, ...appended];
      return sameOrder(current, nextOrder) ? current : nextOrder;
    });
  }, [baseFiltered, sortBy]);

  useEffect(() => {
    if (!selectedSymbol && filtered[0]) {
      setSelectedSymbol(filtered[0].symbol);
    }
  }, [filtered, selectedSymbol]);

  useEffect(() => {
    window.localStorage.setItem(
      layoutStorageKey,
      JSON.stringify({
        minVolume,
        coinListWidth,
        selectedSymbol,
        sortBy,
        coinOrder,
        chartIntervals,
        theme,
        chartCount,
        alertSound,
        impulseEnabled,
        impulseThreshold,
        majorImpulseEnabled,
        telegramSettings,
        showWatermark
      })
    );
  }, [alertSound, chartCount, chartIntervals, coinListWidth, coinOrder, impulseEnabled, impulseThreshold, majorImpulseEnabled, minVolume, selectedSymbol, showWatermark, sortBy, telegramSettings, theme]);

  useEffect(() => {
    window.localStorage.setItem(favoritesStorageKey, JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (chartExpanded || isEditableTarget(event.target)) {
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setPage(0);
      }
      if (event.key === " " && event.target instanceof HTMLElement && event.target.closest("button, a[href], summary")) return;
      if (isHome && event.key === " " && !event.shiftKey) {
        event.preventDefault();
        setPage((current) => Math.min(pages - 1, current + 1));
      }
      if (isHome && event.key === " " && event.shiftKey) {
        event.preventDefault();
        setPage((current) => Math.max(0, current - 1));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pages, isHome, chartExpanded]);

  return (
    <main className={isHome ? "workspace-shell flex h-dvh flex-col overflow-hidden bg-surface text-slate-100" : "contents"}>
      {isHome && <>
      <TopToolbar
        alertSound={alertSound}
        favoritesCount={favorites.length}
        marketSummary={selectedSnapshot ? {
          symbol: selectedSnapshot.symbol,
          price: formatPrice(selectedSnapshot.price),
          change: formatSignedPercent(selectedSnapshot.change24h),
          rising: selectedSnapshot.change24h >= 0,
          volume: compactQuoteVolume.format(selectedSnapshot.volume24h)
        } : null}
        minVolume={minVolume}
        mode={demoMode ? "Demo" : connectionState === "connected" ? "Live" : connectionState === "connecting" ? "Connecting" : "Stale / recovery"}
        onAlertsOpen={() => setAlertsOpen(true)}
        onMinVolumeChange={(value) => {
          setMinVolume(value);
          setPage(0);
        }}
        onSearchOpen={() => setSearchOpen(true)}
        onWatchlistOnlyChange={setWatchlistOnly}
        chartCount={chartCount}
        onChartCountChange={setChartCount}
        onThemeChange={handleThemeChange}
        onAlertSoundChange={setAlertSound}
        impulseEnabled={impulseEnabled}
        impulseThreshold={impulseThreshold}
        majorImpulseEnabled={majorImpulseEnabled}
        onImpulseEnabledChange={setImpulseEnabled}
        onImpulseThresholdChange={setImpulseThreshold}
        onMajorImpulseEnabledChange={setMajorImpulseEnabled}
        onShowWatermarkChange={setShowWatermark}
        onTelegramSettingsChange={setTelegramSettings}
        showWatermark={showWatermark}
        telegramSettings={telegramSettings}
        theme={theme}
        watchlistOnly={watchlistOnly}
      />

      <div
        className="workspace-body relative grid min-h-0 min-w-0 flex-1"
        style={{ "--watchlist-width": `${coinListWidth}px` } as CSSProperties}
      >
        <section aria-label="Графики" className="workspace-chart-pane flex min-h-0 min-w-0 flex-col">
          <div className="workspace-chart-scroll min-h-0 flex-1">
            {visible.length > 0 ? (
              <div className="workspace-chart-grid grid h-full" style={chartGridStyle(chartCount)}>
                {visible.map(({ interval, snapshot }, index) => {
                  const expanded = focusedChart?.tile === index && focusedChart.symbol === snapshot.symbol;
                  return (
                    <ChartTile
                      interval={expanded ? focusedChart.interval : interval}
                      historyDepth={historyDepth}
                      key={`${snapshot.symbol}-${index}-${interval}`}
                      onIntervalChange={expanded ? setExpandedInterval : (nextInterval) => updateInterval(index, nextInterval, setChartIntervals)}
                      expanded={expanded}
                      onExpand={trigger => expandChart(snapshot.symbol, interval, index, trigger)}
                      onClose={closeExpandedChart}
                      refreshMs={refreshMs}
                      showWatermark={showWatermark}
                      snapshot={snapshot}
                      syncCrosshair={syncCrosshair}
                      theme={theme}
                      tileIndex={index}
                      tileLayout={chartCount}
                      onSyncCrosshairChange={handleSyncCrosshairChange}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="flex h-full items-center justify-center rounded-lg border border-line bg-panel p-4 text-center text-sm text-slate-400">
                {snapshots.length > 0 ? "Нет контрактов по выбранным фильтрам" : "Ожидаем рыночные данные"}
              </div>
            )}
          </div>
        </section>

        <div
          aria-label="Ширина таблицы монет"
          aria-orientation="vertical"
          aria-valuemax={maxCoinListWidth}
          aria-valuemin={minCoinListWidth}
          aria-valuenow={coinListWidth}
          className="workspace-resizer cursor-col-resize"
          onKeyDown={event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const step = event.key === "ArrowLeft" ? 16 : -16;
            setCoinListWidth(current => clampCoinListWidth(current + step));
          }}
          onMouseDown={event => startCoinListResize(event, coinListWidth, setCoinListWidth)}
          role="separator"
          tabIndex={0}
        />
        <CoinList
          favorites={favorites}
          hasMarketData={snapshots.length > 0}
          onFavoriteToggle={toggleFavoriteSymbol}
          onPreload={preloadSymbolHistory}
          onCancelPreload={cancelPreload}
          onSelect={selectSymbol}
          onOpenChart={openWatchlistChart}
          onSortChange={(nextSort) => {
            setSortBy(nextSort);
            setCoinOrder(sortSnapshots(baseFiltered, nextSort).map((snapshot) => snapshot.symbol));
          }}
          selectedSymbol={selectedSnapshot?.symbol ?? null}
          sortBy={sortBy}
          snapshots={filtered}
        />
      </div>
      {chartExpanded && <div aria-hidden className="fixed inset-0 z-[60] bg-black/55" onClick={closeExpandedChart} />}
      {focusedChart && previewSnapshot && <ChartTile key={previewSnapshot.symbol} expanded interval={focusedChart.interval}
        historyDepth={historyDepth} onIntervalChange={setExpandedInterval} onClose={closeExpandedChart} refreshMs={refreshMs}
        showWatermark={showWatermark} snapshot={previewSnapshot} syncCrosshair={syncCrosshair} theme={theme} tileIndex={0}
        tileLayout={1} onSyncCrosshairChange={handleSyncCrosshairChange} />}
      </>}
      <QuickSearch onSelect={openSymbol} onClose={() => setSearchOpen(false)} open={searchOpen} snapshots={filtered} />
      <AlertStack impulses={priceImpulseEvents} prices={priceAlertEvents} onSelect={openSymbol}
        onDismissImpulse={(id) => setPriceImpulseEvents(current => current.filter(event => event.id !== id))}
        onDismissPrice={(id) => setPriceAlertEvents(current => current.filter(event => event.id !== id))} />
      {!isHome && <button type="button" aria-label="Менеджер алертов" title="Менеджер алертов" className="fixed bottom-3 left-3 z-50 rounded border border-line bg-panel px-3 py-2 text-xs text-slate-200 shadow-lg" onClick={() => setAlertsOpen(true)}>Алерты</button>}
      <AlertManager open={alertsOpen} onClose={closeAlertManager} onSelect={openSymbol}
        selectedSymbol={selectedSnapshot?.symbol ?? null} snapshots={snapshots} history={alertHistory}
        onClearHistory={() => setAlertHistory([])} impulseEnabled={impulseEnabled} impulseThreshold={impulseThreshold}
        majorImpulseEnabled={majorImpulseEnabled} onImpulseEnabledChange={setImpulseEnabled}
        onImpulseThresholdChange={setImpulseThreshold} onMajorImpulseEnabledChange={setMajorImpulseEnabled} />
    </main>
  );
}

function orderSnapshots(snapshots: MarketSnapshot[], order: string[]): MarketSnapshot[] {
  if (order.length === 0) {
    return snapshots;
  }
  const bySymbol = new Map(snapshots.map((snapshot) => [snapshot.symbol, snapshot]));
  const ordered = order.map((symbol) => bySymbol.get(symbol)).filter((snapshot): snapshot is MarketSnapshot => Boolean(snapshot));
  const orderedSymbols = new Set(order);
  const appended = snapshots.filter((snapshot) => !orderedSymbols.has(snapshot.symbol));
  return [...ordered, ...appended];
}

function sortSnapshots(snapshots: MarketSnapshot[], sortBy: SortKey): MarketSnapshot[] {
  return [...snapshots].sort((a, b) => b[sortBy] - a[sortBy]);
}

function appendAlertHistory(current: AlertHistoryEntry[], entry: AlertHistoryEntry): AlertHistoryEntry[] {
  return [entry, ...current.filter(item => !(item.kind === entry.kind && item.event.id === entry.event.id))]
    .sort((a, b) => historyTime(b) - historyTime(a)).slice(0, 500);
}

function historyTime(entry: AlertHistoryEntry) {
  return entry.kind === "price" ? entry.event.createdAt : entry.event.detectedAt;
}

function loadAlertHistory(): AlertHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const stored: unknown = JSON.parse(localStorage.getItem("screener.alert.history.v1") ?? "null");
    if (Array.isArray(stored)) return stored.filter((item): item is AlertHistoryEntry => {
      if (!item?.event || typeof item.event.id !== "string" || typeof item.event.symbol !== "string") return false;
      return item.kind === "price" ? isPriceAlertEvent(item.event) :
        (item.kind === "impulse" || item.kind === "major") && Number.isFinite(item.event.detectedAt) && Number.isFinite(item.event.changePercent);
    }).sort((a, b) => historyTime(b) - historyTime(a)).slice(0, 500);
    const impulses = loadEvents<PriceImpulseEvent>("screener.events.impulse").map(event => ({ kind: event.title === "BTC/ETH 1m импульс" ? "major" : "impulse", event }) as AlertHistoryEntry);
    const prices = loadEvents<PriceAlertEvent>("screener.events.price").filter(isPriceAlertEvent).map(event => ({ kind: "price", event }) as AlertHistoryEntry);
    return [...impulses, ...prices].sort((a, b) => historyTime(b) - historyTime(a)).slice(0, 500);
  } catch { return []; }
}

function sameOrder(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((symbol, index) => symbol === right[index]);
}

function updateInterval(index: number, interval: BinanceInterval, setChartIntervals: Dispatch<SetStateAction<BinanceInterval[]>>) {
  setChartIntervals((current) => current.map((value, currentIndex) => (currentIndex === index ? interval : value)));
}

function toggleFavorite(symbol: string, setFavorites: Dispatch<SetStateAction<string[]>>) {
  setFavorites((current) => {
    if (current.includes(symbol)) {
      return current.filter((item) => item !== symbol);
    }
    return [...current, symbol];
  });
}

function loadLayout(): {
  minVolume: number;
  coinListWidth: number;
  selectedSymbol: string | null;
  sortBy: SortKey;
  coinOrder: string[];
  chartIntervals: BinanceInterval[];
  theme: ScreenerTheme;
  chartCount: 1 | 2 | 3 | 4;
  alertSound: AlertSound;
  impulseEnabled: boolean;
  impulseThreshold: number;
  majorImpulseEnabled: boolean;
  showWatermark: boolean;
  telegramSettings: TelegramSettings;
} {
  if (typeof window === "undefined") {
    return defaultLayout();
  }

  try {
    const raw = window.localStorage.getItem(layoutStorageKey);
    if (!raw) {
      return defaultLayout();
    }
    const parsed = JSON.parse(raw) as Partial<ReturnType<typeof defaultLayout>>;
    return {
      ...defaultLayout(),
      ...parsed,
      coinListWidth: typeof parsed.coinListWidth === "number" ? clampCoinListWidth(parsed.coinListWidth) : defaultLayout().coinListWidth,
      impulseThreshold: normalizeImpulseThreshold(parsed.impulseThreshold),
      majorImpulseEnabled: typeof parsed.majorImpulseEnabled === "boolean" ? parsed.majorImpulseEnabled : defaultLayout().majorImpulseEnabled,
      sortBy: normalizeSortKey(parsed.sortBy),
      telegramSettings: normalizeTelegramSettings(parsed.telegramSettings),
      theme: normalizeTheme(parsed.theme),
      showWatermark: typeof parsed.showWatermark === "boolean" ? parsed.showWatermark : defaultLayout().showWatermark
    };
  } catch {
    return defaultLayout();
  }
}

function defaultLayout() {
  return {
    minVolume: 0,
    coinListWidth: 332,
    selectedSymbol: null,
    sortBy: "volume24h" as SortKey,
    coinOrder: [],
    chartIntervals: ["1m", "5m", "1h", "1d"] as BinanceInterval[],
    theme: "terminal" as ScreenerTheme,
    chartCount: 4 as const,
    alertSound: "ping" as AlertSound,
    impulseEnabled: true,
    impulseThreshold: 5,
    majorImpulseEnabled: true,
    showWatermark: true,
    telegramSettings: defaultTelegramSettings()
  };
}

function normalizeImpulseThreshold(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(50, Math.max(0.1, parsed)) : 5;
}

function normalizeSortKey(value: unknown): SortKey {
  return value === "change24h" || value === "natr" || value === "volume24h" || value === "tradeCount" ? value : "volume24h";
}

function normalizeTheme(value: unknown): ScreenerTheme {
  return value === "terminal" ||
    value === "midnight" ||
    value === "graphite" ||
    value === "obsidian" ||
    value === "arctic" ||
    value === "ember" ||
    value === "royal" ||
    value === "forest" ||
    value === "steel" ||
    value === "neon" ||
    value === "paper" ||
    value === "daylight" ||
    value === "glass"
    ? value
    : "terminal";
}

function chartGridStyle(chartCount: 1 | 2 | 3 | 4): CSSProperties {
  return {
    "--chart-columns": chartCount === 1 ? 1 : 2,
    "--chart-rows": chartCount <= 2 ? 1 : 2
  } as CSSProperties;
}

function clampCoinListWidth(width: number) {
  return Math.min(maxCoinListWidth, Math.max(minCoinListWidth, width));
}

function startCoinListResize(event: ReactMouseEvent<HTMLDivElement>, startWidth: number, setCoinListWidth: Dispatch<SetStateAction<number>>) {
  event.preventDefault();
  const startX = event.clientX;

  const onMouseMove = (moveEvent: MouseEvent) => {
    setCoinListWidth(clampCoinListWidth(startWidth + startX - moveEvent.clientX));
  };
  const onMouseUp = () => {
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mouseup", onMouseUp);
  };

  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tagName = target.tagName.toLowerCase();
  return tagName === "input" || tagName === "textarea" || tagName === "select" || target.isContentEditable;
}

function loadFavorites(): string[] {
  if (typeof window === "undefined") {
    return ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
  }

  try {
    const raw = window.localStorage.getItem(favoritesStorageKey);
    if (!raw) {
      return ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
  }
}

function formatMenuBarPrice(value: number | undefined): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  if (value >= 1000) {
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
  }
  if (value >= 100) {
    return value.toFixed(1);
  }
  if (value >= 1) {
    return value.toFixed(2);
  }
  return value.toFixed(5);
}

type MenuBarCandleState = {
  bucket: number | null;
  open: number | null;
  direction: "up" | "down";
};

function emptyMenuBarCandleState(): MenuBarCandleState {
  return {
    bucket: null,
    open: null,
    direction: "up"
  };
}

function formatMenuBarStatusPrice(value: number | undefined, state: MenuBarCandleState, candleBucket: number): { value?: string; direction: "up" | "down" } {
  const formatted = formatMenuBarPrice(value);
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return { value: formatted, direction: state.direction };
  }

  if (state.bucket === null || state.open === null) {
    state.bucket = candleBucket;
    state.open = value;
    state.direction = "up";
    return { value: formatted, direction: state.direction };
  }

  if (state.bucket !== candleBucket) {
    state.bucket = candleBucket;
    state.open = value;
  }

  state.direction = value >= state.open ? "up" : "down";

  return { value: formatted, direction: state.direction };
}

function formatSignedPercent(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function collectTriggeredPriceAlerts(snapshots: Pick<MarketSnapshot, "symbol" | "price">[]): PriceAlertEvent[] {
  if (typeof window === "undefined" || snapshots.length === 0) {
    return [];
  }

  const bySymbol = new Map(snapshots.map((snapshot) => [snapshot.symbol, snapshot]));
  const fired: PriceAlertEvent[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key?.startsWith(`${chartAlertsStoragePrefix}.`)) {
      continue;
    }

    const symbol = key.slice(chartAlertsStoragePrefix.length + 1);
    const snapshot = bySymbol.get(symbol);
    if (!snapshot || !Number.isFinite(snapshot.price) || snapshot.price <= 0) {
      continue;
    }

    const alerts = loadStoredPriceAlerts(key);
    if (alerts.length === 0) {
      continue;
    }

    const remaining: StoredPriceAlert[] = [];
    let changed = false;
    for (const alert of alerts) {
      const crossed = shouldTriggerPriceAlert(alert, snapshot.price);
      if (crossed) {
        changed = true;
        fired.push({
          id: `${symbol}-${alert.id}-${Date.now()}`,
          alertId: alert.id,
          symbol,
          price: alert.price,
          lastPrice: snapshot.price,
          direction: alert.direction,
          createdAt: Date.now()
        });
      } else {
        remaining.push(alert);
      }
    }

    if (changed) {
      window.localStorage.setItem(key, JSON.stringify(remaining));
      broadcastChartAlertSync(symbol, remaining);
    }
  }
  return fired;
}

function priceAlertDedupeKey(event: PriceAlertEvent): string {
  return `${event.symbol}:${event.alertId ?? `${event.direction}:${event.price}`}`;
}

function loadStoredPriceAlerts(key: string): StoredPriceAlert[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isStoredPriceAlert);
  } catch {
    return [];
  }
}

function isPriceAlertEvent(value: unknown): value is PriceAlertEvent {
  const candidate = value as Partial<PriceAlertEvent>;
  return (
    Boolean(candidate) &&
    typeof candidate.id === "string" &&
    typeof candidate.symbol === "string" &&
    typeof candidate.price === "number" &&
    Number.isFinite(candidate.price) &&
    typeof candidate.lastPrice === "number" &&
    Number.isFinite(candidate.lastPrice) &&
    (candidate.direction === "above" || candidate.direction === "below") &&
    typeof candidate.createdAt === "number"
  );
}

function broadcastChartAlertSync(symbol: string, alerts: StoredPriceAlert[]) {
  try {
    const drawings = JSON.parse(window.localStorage.getItem(`${chartDrawingsStoragePrefix}.${symbol}`) ?? "[]") as unknown;
    window.dispatchEvent(
      new CustomEvent(chartObjectsSyncEvent, {
        detail: {
          source: "workspace-price-alert-monitor",
          symbol,
          drawings: Array.isArray(drawings) ? drawings : [],
          alerts
        }
      })
    );
  } catch {
    // The chart will still reload the updated alerts from storage on the next symbol mount.
  }
}

function formatPrice(value: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: Math.abs(value) >= 100 ? 2 : 8
  }).format(value);
}
