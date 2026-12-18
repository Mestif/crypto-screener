"use client";

import { Activity, ArrowDownRight, ArrowUpRight, X } from "lucide-react";
import type { PriceImpulseEvent } from "@/hooks/use-price-impulse-alerts";

type PriceImpulseToastsProps = {
  events: PriceImpulseEvent[];
  onDismiss: (id: string) => void;
  onSelect: (symbol: string) => void;
};

export function PriceImpulseToasts({ events, onDismiss, onSelect }: PriceImpulseToastsProps) {
  if (events.length === 0) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[330px] max-w-[calc(100vw-2rem)] flex-col gap-2">
      {events.map((event) => {
        const positive = event.direction === "up";
        return (
          <button
            className="pointer-events-auto group overflow-hidden rounded-lg border border-line/80 bg-panel/95 text-left shadow-[0_18px_48px_rgba(0,0,0,0.42)] ring-1 ring-white/[0.03] backdrop-blur transition hover:border-slate-500/70 hover:bg-slate-900/95"
            key={event.id}
            onClick={() => onSelect(event.symbol)}
            type="button"
          >
            <div className={`h-0.5 ${positive ? "bg-emerald-400" : "bg-rose-400"}`} />
            <div className="flex items-start gap-3 p-3">
              <div
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${
                  positive ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300" : "border-rose-400/35 bg-rose-400/10 text-rose-300"
                }`}
              >
                {positive ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-slate-500" />
                  <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">{event.title ?? "Импульс цены"}</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-3">
                  <span className="truncate font-mono text-sm font-semibold text-slate-100">{event.symbol}</span>
                  <span className={`font-mono text-sm font-semibold ${positive ? "text-emerald-300" : "text-rose-300"}`}>
                    {formatSignedPercent(event.changePercent)}
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-500">
                  {formatPrice(event.startPrice)} {"->"} {formatPrice(event.endPrice)}
                </div>
                <div className="mt-2 text-[11px] text-slate-400">Нажмите, чтобы открыть монету на графиках</div>
              </div>
              <span
                className="rounded-md p-1 text-slate-500 opacity-80 transition hover:bg-slate-700/50 hover:text-slate-200 group-hover:opacity-100"
                onClick={(mouseEvent) => {
                  mouseEvent.stopPropagation();
                  onDismiss(event.id);
                }}
                role="button"
                tabIndex={0}
              >
                <X className="h-3.5 w-3.5" />
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

function formatSignedPercent(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function formatPrice(value: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: Math.abs(value) >= 100 ? 2 : 8
  }).format(value);
}
