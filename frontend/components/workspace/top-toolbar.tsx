"use client";

import {
  Bell,
  ChevronDown,
  ScanLine,
  Search,
  Settings2,
  SlidersHorizontal,
  Star,
  Zap
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { WorkspaceBackup } from "./workspace-backup";
import { playAlertSound } from "@/lib/alert-notifications";
import type { TelegramSettings } from "@/lib/telegram-alerts";

export type ScreenerTheme =
  | "terminal"
  | "midnight"
  | "graphite"
  | "obsidian"
  | "arctic"
  | "ember"
  | "royal"
  | "forest"
  | "steel"
  | "neon"
  | "paper"
  | "daylight"
  | "glass";
export type AlertSound =
  | "ping"
  | "bell"
  | "double"
  | "soft"
  | "siren"
  | "pulse"
  | "chime"
  | "alarm"
  | "sharp"
  | "tick"
  | "glass"
  | "sonar"
  | "beacon"
  | "cascade"
  | "urgent"
  | "deep"
  | "notify";

type TopToolbarProps = {
  mode: string;
  minVolume: number;
  theme: ScreenerTheme;
  chartCount: 1 | 2 | 3 | 4;
  favoritesCount: number;
  marketSummary: { symbol: string; price: string; change: string; rising: boolean; volume: string } | null;
  alertSound: AlertSound;
  impulseEnabled: boolean;
  impulseThreshold: number;
  majorImpulseEnabled: boolean;
  showWatermark: boolean;
  telegramSettings: TelegramSettings;
  watchlistOnly: boolean;
  onMinVolumeChange: (value: number) => void;
  onAlertsOpen: () => void;
  onSearchOpen: () => void;
  onWatchlistOnlyChange: (enabled: boolean) => void;
  onThemeChange: (theme: ScreenerTheme) => void;
  onAlertSoundChange: (sound: AlertSound) => void;
  onChartCountChange: (count: 1 | 2 | 3 | 4) => void;
  onImpulseEnabledChange: (enabled: boolean) => void;
  onImpulseThresholdChange: (value: number) => void;
  onMajorImpulseEnabledChange: (enabled: boolean) => void;
  onShowWatermarkChange: (enabled: boolean) => void;
  onTelegramSettingsChange: (settings: TelegramSettings) => void;
};

const themes: { label: string; value: ScreenerTheme }[] = [
  { label: "Terminal", value: "terminal" },
  { label: "Midnight", value: "midnight" },
  { label: "Graphite", value: "graphite" },
  { label: "Obsidian", value: "obsidian" },
  { label: "Arctic", value: "arctic" },
  { label: "Ember", value: "ember" },
  { label: "Royal", value: "royal" },
  { label: "Forest", value: "forest" },
  { label: "Steel", value: "steel" },
  { label: "Neon", value: "neon" },
  { label: "Paper", value: "paper" },
  { label: "Daylight", value: "daylight" },
  { label: "Glass", value: "glass" }
];

const alertSounds: { label: string; value: AlertSound }[] = [
  { label: "Ping", value: "ping" },
  { label: "Bell", value: "bell" },
  { label: "Double", value: "double" },
  { label: "Soft", value: "soft" },
  { label: "Siren", value: "siren" },
  { label: "Pulse", value: "pulse" },
  { label: "Chime", value: "chime" },
  { label: "Alarm", value: "alarm" },
  { label: "Sharp", value: "sharp" },
  { label: "Tick", value: "tick" },
  { label: "Glass", value: "glass" },
  { label: "Sonar", value: "sonar" },
  { label: "Beacon", value: "beacon" },
  { label: "Cascade", value: "cascade" },
  { label: "Urgent", value: "urgent" },
  { label: "Deep", value: "deep" },
  { label: "Notify", value: "notify" }
];
const settingsRow = "flex min-h-8 w-full items-center justify-between gap-2 rounded-md border border-line bg-surface px-2 text-xs text-slate-400 transition hover:text-slate-100 focus-visible:outline focus-visible:outline-1";
const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const volumePresets = [0, 50_000_000, 100_000_000, 500_000_000] as const;

export function TopToolbar({
  mode,
  minVolume,
  theme,
  chartCount,
  favoritesCount,
  marketSummary,
  alertSound,
  impulseEnabled,
  impulseThreshold,
  majorImpulseEnabled,
  showWatermark,
  telegramSettings,
  watchlistOnly,
  onMinVolumeChange,
  onAlertsOpen,
  onSearchOpen,
  onWatchlistOnlyChange,
  onThemeChange,
  onAlertSoundChange,
  onChartCountChange,
  onImpulseEnabledChange,
  onImpulseThresholdChange,
  onMajorImpulseEnabledChange,
  onShowWatermarkChange,
  onTelegramSettingsChange
}: TopToolbarProps) {
  const [panel, setPanel] = useState<"volume" | "impulse" | "settings" | null>(null);
  const [openMenu, setOpenMenu] = useState<"telegram" | "theme" | "sound" | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function togglePanel(next: NonNullable<typeof panel>, button: HTMLButtonElement) {
    trigger.current = button;
    setPanel(panel === next ? null : next);
    setOpenMenu(null);
  }

  useEffect(() => {
    if (panel) panelRef.current?.querySelector<HTMLElement>("button, input")?.focus();
  }, [panel]);

  useEffect(() => {
    if (!panel) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest("[data-toolbar-popover]")) setPanel(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (openMenu) {
        setOpenMenu(null);
        panelRef.current?.querySelector<HTMLElement>(`[data-settings-section="${openMenu}"]`)?.focus();
        return;
      }
      setPanel(null);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [panel, openMenu]);

  const panelClass = "absolute top-[calc(100%+6px)] z-50 max-h-[calc(100dvh-8rem)] max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-lg border border-line bg-panel text-slate-200 shadow-xl";
  const workspaceButton = "workspace-button";
  const live = mode === "Live";

  return (
    <header className="glass-panel workspace-toolbar relative z-40 grid shrink-0 items-center border-b border-line bg-panel">
      <div className="workspace-brand flex min-w-0 items-center gap-2.5">
        <div aria-hidden className="workspace-brand-mark"><ScanLine size={18} strokeWidth={2.5} /></div>
        <div className="min-w-0 leading-tight">
          <h1 className="workspace-brand-title truncate">Screener</h1>
          <span className="workspace-caption block truncate">Binance Futures</span>
        </div>
      </div>

      <section className="workspace-market" aria-label="Сводка контракта">
        <div className="min-w-0">
          <span className="workspace-caption block">Контракт</span>
          <h2 className="truncate" title={marketSummary?.symbol}>{marketSummary?.symbol ?? "—"}</h2>
        </div>
        <dl className="workspace-metrics">
          <div className="workspace-metric workspace-metric-price">
            <dt className="workspace-caption">Цена, USDT</dt>
            <dd>{marketSummary?.price ?? "—"}</dd>
          </div>
          <div className="workspace-metric">
            <dt className="workspace-caption">Изм. за 24ч</dt>
            <dd className={marketSummary ? marketSummary.rising ? "text-emerald-400" : "text-red-400" : undefined}>{marketSummary?.change ?? "—"}</dd>
          </div>
          <div className="workspace-metric workspace-metric-volume">
            <dt className="workspace-caption">Объём за 24ч</dt>
            <dd>{marketSummary?.volume ?? "—"}</dd>
          </div>
        </dl>
      </section>

      <div className="workspace-quick-controls">
        <button aria-label="Поиск" title="Поиск тикера (⌘K / Ctrl+K)" className={`${workspaceButton} workspace-search`} onClick={onSearchOpen} type="button">
          <Search size={15} /><span className="hidden min-[460px]:inline">Поиск тикера</span><kbd aria-hidden>⌘ K</kbd>
        </button>

        <div role="group" aria-label="Раскладка графиков" className="workspace-layout-control">
          {([1, 2, 3, 4] as const).map(count => (
            <ViewButton active={chartCount === count} key={count} label={`${count} график${count === 1 ? "" : "а"}`} onClick={() => onChartCountChange(count)}>
              <GridPreview count={count} />
            </ViewButton>
          ))}
        </div>

        <button aria-label={`Избранное (${favoritesCount})`} aria-pressed={watchlistOnly} title="Только избранные монеты" className={workspaceButton}
          onClick={() => onWatchlistOnlyChange(!watchlistOnly)} type="button">
          <Star size={14} fill={watchlistOnly ? "currentColor" : "none"} /><span className="hidden xl:inline">Избранное</span><span className="workspace-control-value tabular-nums">{favoritesCount}</span>
        </button>

        <button data-toolbar-popover aria-label="Фильтр объёма" aria-controls="toolbar-volume" aria-expanded={panel === "volume"} title="Минимальный объём за 24 часа"
          data-filter-active={minVolume > 0} className={workspaceButton} onClick={event => togglePanel("volume", event.currentTarget)} type="button">
          <SlidersHorizontal size={14} /><span className="hidden lg:inline">Объём</span><span className="workspace-control-value tabular-nums">{minVolume === 0 ? "Любой" : compactNumber.format(minVolume)}</span>
        </button>
      </div>

      <div className="workspace-actions">
        <span className="workspace-status" data-live={live} title={mode}>
          {mode === "Stale / recovery" ? "Recovery" : mode === "Connecting" ? "Связь…" : mode}
        </span>
        <button aria-label="Менеджер алертов" title="Менеджер алертов" className={workspaceButton} onClick={onAlertsOpen} type="button">
          <Bell size={15} />
        </button>
        <button data-toolbar-popover aria-label="Правила импульса" aria-controls="toolbar-impulse" aria-expanded={panel === "impulse"}
          title={`IMPULSE: ${impulseEnabled ? `${impulseThreshold}%` : "выкл."} · BTC/ETH: ${majorImpulseEnabled ? "вкл." : "выкл."}`}
          className={workspaceButton} onClick={event => togglePanel("impulse", event.currentTarget)} type="button">
          <Zap size={14} fill={impulseEnabled || majorImpulseEnabled ? "currentColor" : "none"} />
        </button>
        <button data-toolbar-popover aria-label="Настройки" aria-controls="toolbar-settings" aria-expanded={panel === "settings"} title="Настройки"
          className={workspaceButton} onClick={event => togglePanel("settings", event.currentTarget)} type="button">
          <Settings2 size={15} />
        </button>
      </div>

      {panel === "volume" && <div ref={panelRef} data-toolbar-popover id="toolbar-volume" className={`${panelClass} right-2.5 w-64 p-3 min-[840px]:right-[28%]`}>
        <label className="block text-xs font-medium">
          Минимальный объём за 24ч
          <span className="mt-2 flex items-center gap-2 rounded-md border border-line bg-surface px-2">
            <input aria-label="Минимальный объём за 24ч" className="h-8 min-w-0 flex-1 bg-transparent text-right tabular-nums" min={0} step={5_000_000} type="number"
              value={minVolume} onChange={event => onMinVolumeChange(Math.max(0, Number(event.target.value)))} />
            <span className="text-[11px] font-normal text-slate-500">USDT</span>
          </span>
        </label>
        <div aria-label="Пороги объёма" role="group" className="mt-2 grid grid-cols-4 gap-1">
          {volumePresets.map(value => (
            <button key={value} type="button" className={workspaceButton} aria-pressed={minVolume === value}
              onClick={() => { onMinVolumeChange(value); setPanel(null); trigger.current?.focus(); }}>
              {value === 0 ? "Любой" : compactNumber.format(value)}
            </button>
          ))}
        </div>
      </div>}

      {panel === "impulse" && <div ref={panelRef} data-toolbar-popover id="toolbar-impulse" className={`${panelClass} right-2.5 w-64 p-3`}>
        <h2 className="mb-1 text-xs font-semibold">Правила импульса</h2>
        <div className="flex items-center gap-2 border-b border-line py-2 text-xs">
          <label className="flex flex-1 items-center gap-2"><input type="checkbox" aria-label="Импульс за 60 секунд" checked={impulseEnabled} onChange={event => onImpulseEnabledChange(event.target.checked)} /> IMPULSE · 60с</label>
          <input aria-label="Порог IMPULSE" className="h-7 w-14 rounded border border-line bg-surface text-right tabular-nums" type="number" min={0.1} max={50} step={0.1} disabled={!impulseEnabled}
            value={impulseThreshold} onChange={event => onImpulseThresholdChange(clampPercent(Number(event.target.value)))} />
          <span className="text-slate-500">%</span>
        </div>
        <label className="flex items-center gap-2 pt-2 text-xs"><input type="checkbox" aria-label="BTC/ETH от открытия 1m" checked={majorImpulseEnabled} onChange={event => onMajorImpulseEnabledChange(event.target.checked)} /> BTC/ETH · 1м <span className="ml-auto tabular-nums text-slate-500">1%</span></label>
      </div>}

      {panel === "settings" && <div ref={panelRef} data-toolbar-popover id="toolbar-settings" className={`${panelClass} right-2.5 w-[300px] p-3`}>
        <h2 className="mb-2 text-xs font-semibold">Настройки</h2>
        <div className="space-y-1.5">
          <Dropdown section="theme" label="Тема" onOpenChange={open => setOpenMenu(open ? "theme" : null)} open={openMenu === "theme"}
            options={themes} value={theme} onChange={value => { onThemeChange(value); setOpenMenu(null); }} />
          <label className="flex min-h-8 items-center justify-between gap-2 px-2 text-xs text-slate-400">
            Тикер на графике
            <input checked={showWatermark} onChange={event => onShowWatermarkChange(event.target.checked)} type="checkbox" />
          </label>
          <Dropdown section="sound" label="Звук" onOpenChange={open => setOpenMenu(open ? "sound" : null)} open={openMenu === "sound"}
            options={alertSounds} value={alertSound} onChange={value => { onAlertSoundChange(value); playAlertSound(value); setOpenMenu(null); }} />
          <TelegramDropdown onChange={onTelegramSettingsChange} onOpenChange={open => setOpenMenu(open ? "telegram" : null)} open={openMenu === "telegram"} settings={telegramSettings} />
          <WorkspaceBackup />
        </div>
      </div>}
    </header>
  );
}

function TelegramDropdown({
  onChange,
  onOpenChange,
  open,
  settings
}: {
  onChange: (settings: TelegramSettings) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  settings: TelegramSettings;
}) {
  const hasCustomToken = settings.botToken.trim().length > 0;
  const ready = settings.chatId.trim().length > 0;
  const [connecting, setConnecting] = useState(false);
  const [connectStatus, setConnectStatus] = useState("");

  async function connectTelegram() {
    const botToken = settings.botToken.trim();
    setConnecting(true);
    setConnectStatus(hasCustomToken ? "Открываю Telegram..." : "Открываю Telegram через официального бота...");
    try {
      const first = await resolveTelegramChat(botToken);
      if (first.botUsername) {
        window.open(`https://t.me/${first.botUsername}?start=cryptowatcher`, "_blank", "noopener,noreferrer");
      }
      if (first.chatId) {
        await finishTelegramConnect(settings, onChange, first.chatId);
        setConnectStatus(`Подключено: ${first.chatTitle || first.chatId}`);
        return;
      }

      setConnectStatus("Нажмите Start или напишите любое сообщение боту.");
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await delay(1800);
        const next = await resolveTelegramChat(botToken);
        if (next.chatId) {
          await finishTelegramConnect(settings, onChange, next.chatId);
          setConnectStatus(`Подключено: ${next.chatTitle || next.chatId}`);
          return;
        }
      }
      setConnectStatus("Chat ID не найден. Напишите сообщение боту и нажмите кнопку еще раз.");
    } catch (error) {
      setConnectStatus(error instanceof Error ? error.message : "Не удалось подключить Telegram.");
    } finally {
      setConnecting(false);
    }
  }

  return (
    <div>
      <button
        className={settingsRow}
        data-settings-section="telegram"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
        type="button"
      >
        <span>Telegram</span>
        <span className="flex items-center gap-2 text-slate-300">{settings.enabled && ready ? "Подключён" : settings.enabled ? "Не настроен" : "Выкл."}<ChevronDown aria-hidden size={13} className={open ? "rotate-180" : ""} /></span>
      </button>
      {open ? (
        <div className="py-2 text-[11px]">
          <button
            className={`flex h-8 w-full items-center justify-center rounded-md border text-xs font-semibold transition ${
              settings.enabled
                ? "border-rose-400/30 bg-rose-400/10 text-rose-200 hover:bg-rose-400/16"
                : "border-sky-400/35 bg-sky-400/12 text-sky-100 hover:bg-sky-400/18"
            }`}
            onClick={() => onChange({ ...settings, enabled: !settings.enabled })}
            type="button"
          >
            {settings.enabled ? "Отключить ТГ" : "Подключить ТГ"}
          </button>

          <label className="mt-3 block text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
            Bot token · optional
            <input
              className="mt-1 h-8 w-full rounded-md border border-line/70 bg-surface/80 px-2 font-mono text-[11px] text-slate-200 outline-none focus:border-sky-300/50"
              onChange={(event) => onChange({ ...settings, botToken: event.target.value })}
              placeholder="Пусто = официальный бот"
              type="password"
              value={settings.botToken}
            />
          </label>

          <button
            className="mt-2 flex h-8 w-full items-center justify-center rounded-md border border-sky-400/25 bg-sky-400/10 text-xs font-semibold text-sky-100 transition hover:bg-sky-400/16 disabled:cursor-not-allowed disabled:opacity-55"
            disabled={connecting}
            onClick={() => void connectTelegram()}
            type="button"
          >
            {connecting ? "Ищу Chat ID..." : "Открыть ТГ и получить Chat ID"}
          </button>

          {connectStatus ? <div className="mt-2 rounded-md border border-line/60 bg-surface/45 px-2 py-1.5 text-[10px] leading-4 text-slate-400">{connectStatus}</div> : null}

          <label className="mt-2 block text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
            Chat ID
            <input
              className="mt-1 h-8 w-full rounded-md border border-line/70 bg-surface/80 px-2 font-mono text-[11px] text-slate-200 outline-none focus:border-sky-300/50"
              onChange={(event) => onChange({ ...settings, chatId: event.target.value })}
              placeholder="123456789 или @channel"
              value={settings.chatId}
            />
          </label>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <TelegramCheck label="Impulse" onChange={(checked) => onChange({ ...settings, impulse: checked })} value={settings.impulse} />
            <TelegramCheck label="BTC/ETH" onChange={(checked) => onChange({ ...settings, major: checked })} value={settings.major} />
            <TelegramCheck label="Цена" onChange={(checked) => onChange({ ...settings, price: checked })} value={settings.price} />
          </div>

        </div>
      ) : null}
    </div>
  );
}

async function resolveTelegramChat(botToken: string): Promise<{ botUsername: string; chatId: string; chatTitle: string }> {
  const response = await fetch("/api/alerts/telegram/connect", {
    body: JSON.stringify({ botToken }),
    headers: {
      "Content-Type": "application/json"
    },
    method: "POST"
  });
  const payload = (await response.json()) as { botUsername?: string; chatId?: string; chatTitle?: string; error?: string };
  if (!response.ok) {
    throw new Error(payload.error ?? `Telegram connect failed: ${response.status}`);
  }
  return {
    botUsername: payload.botUsername ?? "",
    chatId: payload.chatId ?? "",
    chatTitle: payload.chatTitle ?? ""
  };
}

async function finishTelegramConnect(settings: TelegramSettings, onChange: (settings: TelegramSettings) => void, chatId: string) {
  const nextSettings = {
    ...settings,
    chatId,
    enabled: true
  };
  onChange(nextSettings);
  await fetch("/api/alerts/telegram", {
    body: JSON.stringify({
      botToken: nextSettings.botToken,
      chatId: nextSettings.chatId,
      text: "CryptoWatcher: Telegram алерты подключены."
    }),
    headers: {
      "Content-Type": "application/json"
    },
    method: "POST"
  }).catch(() => undefined);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function TelegramCheck({ label, onChange, value }: { label: string; onChange: (value: boolean) => void; value: boolean }) {
  return (
    <label className="flex h-8 items-center justify-center gap-1.5 rounded-md border border-line/60 bg-surface/60 px-2 text-slate-400">
      <input checked={value} className="h-3 w-3 accent-sky-400" onChange={(event) => onChange(event.target.checked)} type="checkbox" />
      <span>{label}</span>
    </label>
  );
}

function Dropdown<T extends string>({
  section,
  label,
  onChange,
  onOpenChange,
  open,
  options,
  value
}: {
  section: "theme" | "sound";
  label: string;
  onChange: (value: T) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  options: { label: string; value: T }[];
  value: T;
}) {
  const selected = options.find((item) => item.value === value);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div>
      <button
        ref={button}
        data-settings-section={section}
        aria-expanded={open}
        className={settingsRow}
        onClick={() => onOpenChange(!open)}
        type="button"
      >
        <span>{label}</span>
        <span className="flex items-center gap-2 text-slate-200">{selected?.label ?? value}<ChevronDown aria-hidden size={13} className={open ? "rotate-180" : ""} /></span>
      </button>
      {open ? (
        <div className="mt-1 grid grid-cols-2 gap-0.5 rounded-md border border-line bg-surface p-1 text-[11px]">
          {options.map((item) => (
            <button
              aria-pressed={item.value === value}
              className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left transition hover:bg-panel ${
                item.value === value ? "bg-panel font-medium text-slate-100" : "text-slate-400"
              }`}
              key={item.value}
              onClick={() => { onChange(item.value); button.current?.focus(); }}
              type="button"
            >
              {item.label}
              {item.value === value ? <span aria-hidden className="text-slate-400">✓</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 5;
  }
  return Math.min(50, Math.max(0.1, value));
}

function ViewButton({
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
      aria-pressed={active}
      title={label}
      className="workspace-layout-button"
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function GridPreview({ count }: { count: 1 | 2 | 3 | 4 }) {
  const cells =
    count === 1
      ? ["col-span-2 row-span-2"]
      : count === 2
        ? ["row-span-2", "row-span-2"]
        : count === 3
          ? ["col-span-2", "", ""]
          : ["", "", "", ""];
  return (
    <span className="grid h-3.5 w-3.5 grid-cols-2 grid-rows-2 gap-[1px]">
      {cells.map((className, index) => (
        <span className={`rounded-[1px] bg-current opacity-80 ${className}`} key={index} />
      ))}
    </span>
  );
}
