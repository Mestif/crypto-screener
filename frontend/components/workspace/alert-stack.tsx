"use client";

import { Bell, X, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import type { PriceImpulseEvent } from "@/hooks/use-price-impulse-alerts";
import type { PriceAlertEvent } from "./price-alert-toasts";

export function AlertStack({ impulses, prices, onSelect, onDismissImpulse, onDismissPrice }: {
  impulses: PriceImpulseEvent[]; prices: PriceAlertEvent[];
  onSelect: (symbol: string) => void; onDismissImpulse: (id: string) => void; onDismissPrice: (id: string) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const events = [
    ...impulses.map(event => ({ id: event.id, symbol: event.symbol, title: event.title ?? "Импульс · 60 секунд", value: `${event.changePercent > 0 ? "+" : ""}${event.changePercent.toFixed(2)}%`, time: event.detectedAt, positive: event.direction === "up", dismiss: () => onDismissImpulse(event.id) })),
    ...prices.map(event => ({ id: event.id, symbol: event.symbol, title: "Ценовой алерт", value: String(event.price), time: event.createdAt, positive: event.direction === "above", dismiss: () => onDismissPrice(event.id) }))
  ].sort((a, b) => b.time - a.time);
  if (!events.length) return null;
  return <aside aria-label="Уведомления" className="fixed bottom-3 right-3 z-[70] w-[330px] max-w-[calc(100vw-24px)]">
    <button type="button" onClick={() => setCollapsed(value => !value)} aria-expanded={!collapsed} className="mb-1 flex w-full items-center justify-between rounded border border-line bg-panel px-3 py-2 text-xs text-slate-200">
      <span className="flex items-center gap-2"><Bell size={14} />Уведомления · {events.length}</span>
      {collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
    </button>
    {!collapsed && <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
      {events.map(event => <article key={event.id} className="relative rounded-md border border-line bg-panel shadow-lg">
        <button type="button" onClick={() => onSelect(event.symbol)} className="w-full p-3 pr-9 text-left">
          <div className="text-[10px] text-slate-400">{event.title} · {new Date(event.time).toLocaleTimeString("ru-RU", { hour12: false })}</div>
          <div className="mt-1 flex justify-between gap-2 text-sm font-semibold"><span className="text-slate-100">{event.symbol}</span><span className={event.positive ? "text-emerald-400" : "text-red-400"}>{event.value}</span></div>
        </button>
        <button type="button" aria-label={`Закрыть уведомление ${event.symbol}`} onClick={event.dismiss} className="absolute right-1 top-1 rounded p-1.5 text-slate-400 hover:bg-surface"><X size={14} /></button>
      </article>)}
    </div>}
  </aside>;
}
