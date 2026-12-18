"use client";

import { Bell, Check, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { listPriceAlerts, objectsSyncEvent, readPriceAlerts, savePriceAlerts, type ManagedPriceAlert } from "@/lib/price-alerts";
import type { PriceImpulseEvent } from "@/hooks/use-price-impulse-alerts";
import type { PriceAlertEvent } from "./price-alert-toasts";
import type { MarketSnapshot } from "@/lib/markets";

export type AlertHistoryEntry =
  | { kind: "price"; event: PriceAlertEvent }
  | { kind: "impulse" | "major"; event: PriceImpulseEvent };

type Props = {
  open: boolean;
  onClose: () => void;
  onSelect: (symbol: string) => void;
  selectedSymbol: string | null;
  snapshots: MarketSnapshot[];
  history: AlertHistoryEntry[];
  onClearHistory: () => void;
  impulseEnabled: boolean;
  impulseThreshold: number;
  majorImpulseEnabled: boolean;
  onImpulseEnabledChange: (value: boolean) => void;
  onImpulseThresholdChange: (value: number) => void;
  onMajorImpulseEnabledChange: (value: boolean) => void;
};

const fieldClass = "h-8 min-w-0 rounded border border-line bg-surface px-2 text-xs text-slate-200 outline-none focus:border-slate-500";
const iconClass = "flex h-7 w-7 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-surface hover:text-slate-100";

export function AlertManager(props: Props) {
  const { open, onClose, onSelect, snapshots, selectedSymbol, history } = props;
  const [tab, setTab] = useState<"active" | "history" | "rules">("active");
  const [alerts, setAlerts] = useState<ManagedPriceAlert[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "enabled" | "paused">("all");
  const [historyKind, setHistoryKind] = useState("all");
  const [editor, setEditor] = useState<{ id?: string; symbol: string; price: string; direction: "above" | "below"; label: string } | null>(null);
  const [error, setError] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const dialog = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const update = () => setAlerts(listPriceAlerts(localStorage));
    update();
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>("button")?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopImmediatePropagation(); onClose(); }
      if (event.key === "Tab") {
        const targets = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]') ?? []);
        const first = targets[0], last = targets[targets.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener(objectsSyncEvent, update);
    window.addEventListener("storage", update);
    window.addEventListener("keydown", escape, true);
    return () => { window.removeEventListener(objectsSyncEvent, update); window.removeEventListener("storage", update); window.removeEventListener("keydown", escape, true); previousFocus?.focus(); };
  }, [open, onClose]);

  const visible = useMemo(() => alerts.filter(alert =>
    `${alert.symbol} ${alert.label ?? ""}`.toLowerCase().includes(query.toLowerCase()) &&
    (status === "all" || (status === "enabled" ? alert.enabled !== false : alert.enabled === false))
  ), [alerts, query, status]);
  const historyRows = history.filter(item => item.event.symbol.toLowerCase().includes(query.toLowerCase()) && (historyKind === "all" || item.kind === historyKind));

  if (!open) return null;

  const mutate = (alert: ManagedPriceAlert, remove = false) => {
    const current = readPriceAlerts(localStorage, alert.symbol);
    savePriceAlerts(alert.symbol, remove ? current.filter(item => item.id !== alert.id) : current.map(item => item.id === alert.id ? { ...item, enabled: item.enabled === false } : item));
  };
  const begin = (alert?: ManagedPriceAlert) => {
    const symbol = alert?.symbol ?? selectedSymbol ?? snapshots[0]?.symbol ?? "BTCUSDT";
    setEditor({ id: alert?.id, symbol, price: alert ? String(alert.price) : "", direction: alert?.direction ?? "above", label: alert?.label ?? "" });
    setError("");
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!editor) return;
    const symbol = editor.symbol.trim().toUpperCase();
    const price = Number(editor.price.replace(",", "."));
    if (!snapshots.some(item => item.symbol === symbol)) { setError("Выберите инструмент Binance из списка"); return; }
    if (!Number.isFinite(price) || price <= 0) { setError("Укажите цену больше нуля"); return; }
    const current = readPriceAlerts(localStorage, symbol);
    const existing = editor.id ? current.find(item => item.id === editor.id) : undefined;
    if (editor.id && !existing) { setError("Алерт уже сработал или был удален"); return; }
    const alert = { ...existing, id: existing?.id ?? crypto.randomUUID(), price, direction: editor.direction, label: editor.label.trim().slice(0, 100), enabled: existing?.enabled ?? true, triggered: false, createdAt: existing?.createdAt ?? Date.now() };
    savePriceAlerts(symbol, existing ? current.map(item => item.id === existing.id ? alert : item) : [...current, alert]);
    setEditor(null);
  };

  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 p-3" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialog} aria-label="Менеджер алертов" aria-modal="true" role="dialog" className="flex max-h-[85vh] w-[820px] max-w-full flex-col overflow-hidden rounded-lg border border-line bg-panel text-slate-200 shadow-2xl">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Bell size={16} />Алерты <span className="text-xs font-normal text-slate-500">{alerts.filter(item => item.enabled !== false).length} активных</span></h2>
        <button aria-label="Закрыть менеджер алертов" title="Закрыть" className={iconClass} onClick={onClose}><X size={16} /></button>
      </header>
      <div className="flex items-center gap-1 border-b border-line px-4 pt-2" role="tablist">
        {([['active', 'Ценовые уровни'], ['history', 'История'], ['rules', 'Правила']] as const).map(([value, label]) => <button key={value} role="tab" aria-selected={tab === value} onClick={() => { setTab(value); setEditor(null); setConfirmClear(false); }} className={`border-b-2 px-3 py-2 text-xs ${tab === value ? "border-slate-300 text-slate-100" : "border-transparent text-slate-500 hover:text-slate-200"}`}>{label}</button>)}
      </div>
      {tab !== "rules" && <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded border border-line bg-surface px-2"><Search size={13} className="text-slate-500" /><input aria-label="Поиск алертов" className="min-w-0 w-full bg-transparent text-xs outline-none" placeholder="Тикер" value={query} onChange={event => setQuery(event.target.value)} /></label>
        {tab === "active" ? <>
          <select aria-label="Статус алертов" className={fieldClass} value={status} onChange={event => setStatus(event.target.value as typeof status)}><option value="all">Все</option><option value="enabled">Активные</option><option value="paused">Отключенные</option></select>
          <button onClick={() => begin()} className="flex h-8 items-center gap-1.5 rounded border border-line bg-surface px-3 text-xs hover:border-slate-500"><Plus size={14} />Добавить</button>
        </> : <>
          <select aria-label="Тип события" className={fieldClass} value={historyKind} onChange={event => setHistoryKind(event.target.value)}><option value="all">Все события</option><option value="price">Цена</option><option value="impulse">IMPULSE</option><option value="major">BTC/ETH</option></select>
          <button disabled={!history.length} onClick={() => { if (confirmClear) { props.onClearHistory(); setConfirmClear(false); } else setConfirmClear(true); }} className="h-8 rounded border border-line px-2 text-xs text-slate-400 disabled:opacity-40">{confirmClear ? "Подтвердить очистку" : "Очистить историю"}</button>
        </>}
      </div>}
      {editor && <form onSubmit={submit} className="mx-4 mb-3 border-y border-line bg-surface/40 py-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <input aria-label="Тикер алерта" list="alert-symbols" disabled={Boolean(editor.id)} className={fieldClass} value={editor.symbol} onChange={event => setEditor({ ...editor, symbol: event.target.value.toUpperCase() })} />
          <datalist id="alert-symbols">{snapshots.map(item => <option key={item.symbol} value={item.symbol} />)}</datalist>
          <input autoFocus aria-label="Цена алерта" inputMode="decimal" placeholder="Цена" className={fieldClass} value={editor.price} onChange={event => setEditor({ ...editor, price: event.target.value })} />
          <select aria-label="Условие алерта" className={fieldClass} value={editor.direction} onChange={event => setEditor({ ...editor, direction: event.target.value as "above" | "below" })}><option value="above">Цена ≥ уровня</option><option value="below">Цена ≤ уровня</option></select>
          <div className="flex items-center gap-1"><button aria-label="Сохранить алерт" title="Сохранить" type="submit" className={`${iconClass} border border-line`}><Check size={15} /></button><button aria-label="Отменить редактирование" title="Отменить" type="button" className={iconClass} onClick={() => setEditor(null)}><X size={15} /></button></div>
        </div>
        <input aria-label="Заметка алерта" maxLength={100} placeholder="Заметка" className={`${fieldClass} mt-2 w-full`} value={editor.label} onChange={event => setEditor({ ...editor, label: event.target.value })} />
        {error && <p role="alert" className="mt-2 text-xs text-red-400">{error}</p>}
      </form>}
      <div className="min-h-[200px] overflow-y-auto overscroll-contain">
        {tab === "active" && <>
          <div className="grid grid-cols-[minmax(0,1fr)_110px_100px_92px] gap-2 border-y border-line px-4 py-2 text-[10px] uppercase text-slate-500"><span>Тикер</span><span className="text-right">Уровень</span><span className="text-right">Условие</span><span className="text-right">Действия</span></div>
          {visible.map(alert => <div key={`${alert.symbol}:${alert.id}`} className="grid grid-cols-[minmax(0,1fr)_110px_100px_92px] items-center gap-2 border-b border-line/60 px-4 py-2.5 text-xs">
            <div className="min-w-0"><button onClick={() => { onSelect(alert.symbol); onClose(); }} className="font-semibold hover:underline">{alert.symbol}</button>{alert.label && <p className="mt-1 truncate text-[11px] text-slate-500" title={alert.label}>{alert.label}</p>}</div>
            <span className="text-right tabular-nums">{priceLabel(alert.price)}</span><span className="text-right text-slate-400">{alert.direction === "above" ? "≥" : "≤"} {alert.enabled === false ? "Пауза" : "Активен"}</span>
            <div className="flex justify-end gap-1"><button aria-label={`Алерт ${alert.symbol} включен`} role="switch" aria-checked={alert.enabled !== false} title={alert.enabled === false ? "Включить" : "Отключить"} onClick={() => mutate(alert)} className="flex h-7 w-7 items-center justify-center"><span className={`h-3 w-3 rounded-full border ${alert.enabled === false ? "border-slate-500" : "border-slate-300 bg-slate-300"}`} /></button><button aria-label={`Изменить алерт ${alert.symbol}`} title="Изменить" className={iconClass} onClick={() => begin(alert)}><Pencil size={13} /></button><button aria-label={`Удалить алерт ${alert.symbol}`} title="Удалить" className={iconClass} onClick={() => mutate(alert, true)}><Trash2 size={13} /></button></div>
          </div>)}
          {!visible.length && <p className="px-4 py-10 text-center text-xs text-slate-500">Ценовых алертов нет</p>}
        </>}
        {tab === "history" && <>
          {historyRows.map(({ kind, event }) => <div key={`${kind}:${event.id}`} className="grid grid-cols-[minmax(0,1fr)_100px_135px] gap-3 border-t border-line px-4 py-3 text-xs"><div><button className="font-semibold hover:underline" onClick={() => { onSelect(event.symbol); onClose(); }}>{event.symbol}</button><p className="mt-1 text-[11px] text-slate-500">{kind === "price" ? "Ценовой алерт" : kind === "major" ? "BTC/ETH · 1m" : "IMPULSE · 60s"}</p></div><span className="text-right tabular-nums">{'price' in event ? priceLabel(event.price) : `${event.changePercent > 0 ? "+" : ""}${event.changePercent.toFixed(2)}%`}</span><time className="text-right text-[11px] text-slate-500">{new Date('createdAt' in event ? event.createdAt : event.detectedAt).toLocaleString("ru-RU", { hour12: false })}</time></div>)}
          {!historyRows.length && <p className="px-4 py-10 text-center text-xs text-slate-500">Сработавших алертов нет</p>}
        </>}
        {tab === "rules" && <div className="space-y-0 px-4 py-2">
          <Rule label="IMPULSE · 60 секунд" enabled={props.impulseEnabled} onChange={props.onImpulseEnabledChange}>
            <input aria-label="Процент IMPULSE" type="number" min="0.1" max="100" step="0.1" className={`${fieldClass} w-20 text-right`} value={props.impulseThreshold} onChange={event => { const value = Number(event.target.value); if (value >= 0.1 && value <= 100) props.onImpulseThresholdChange(value); }} /><span className="text-xs text-slate-500">%</span>
          </Rule>
          <Rule label="BTC / ETH · 1m ≥ 1%" enabled={props.majorImpulseEnabled} onChange={props.onMajorImpulseEnabledChange} />
        </div>}
      </div>
    </section>
  </div>;
}

function Rule({ label, enabled, onChange, children }: { label: string; enabled: boolean; onChange: (value: boolean) => void; children?: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3 border-b border-line py-4"><span className="text-xs">{label}</span><div className="flex items-center gap-2">{children}<button role="switch" aria-label={label} aria-checked={enabled} onClick={() => onChange(!enabled)} className={`h-5 w-9 rounded-full border ${enabled ? "border-slate-300 bg-slate-500" : "border-line bg-surface"}`}><span className={`block h-3.5 w-3.5 rounded-full bg-slate-200 transition ${enabled ? "translate-x-4" : "translate-x-0.5"}`} /></button></div></div>;
}

function priceLabel(value: number) { return value.toLocaleString("en-US", { maximumFractionDigits: 8 }); }
