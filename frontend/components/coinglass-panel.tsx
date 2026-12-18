"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import { memo, useEffect, useState } from "react";
import { coinGlassBase, type CoinGlassMarket, type CoinGlassResult, type CoinGlassSnapshot } from "@/lib/coinglass";
import { formatChange, formatValue, percentBetween } from "@/lib/ticker-details";

const messages = {
  ready: "",
  "not-configured": "Ключ CoinGlass API не настроен.",
  "not-covered": "CoinGlass не вернул точное совпадение для этого контракта Binance.",
  restricted: "CoinGlass отклонил запрос. Проверьте ключ и доступ к API.",
  "rate-limited": "Достигнут лимит запросов CoinGlass. Попробуйте позже.",
  unavailable: "CoinGlass временно недоступен."
};

const timeLabel = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" });
function time(value: number | null) {
  return value !== null && value > 0 && Number.isFinite(new Date(value).getTime()) ? timeLabel.format(value) : "—";
}
function usd(value: number | null) { return value === null ? "—" : `$${formatValue(value, 2, true)}`; }
function percent(value: number | null) { return value === null ? "—" : `${value > 0 ? "+" : ""}${formatValue(value, 6)}%`; }
function ratio(value: number | null) { return value === null ? "—" : `${formatValue(value, 3)}×`; }
function changeColor(value: number | null) { return value === null || value === 0 ? "" : value > 0 ? "text-emerald-300" : "text-red-300"; }

export const CoinGlassPanel = memo(function CoinGlassPanel({ symbol }: { symbol: string }) {
  const [result, setResult] = useState<CoinGlassResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const base = coinGlassBase(symbol);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(`/api/coinglass/snapshot?symbol=${encodeURIComponent(symbol)}`, { signal: controller.signal });
        if (!response.ok) throw new Error("CoinGlass request failed");
        const next: CoinGlassResult = await response.json();
        if (!controller.signal.aborted) setResult(next);
      } catch {
        if (!controller.signal.aborted) setResult({ status: "unavailable" });
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    if (base) void load();
    return () => controller.abort();
  }, [symbol, base, attempt]);

  return <div className="min-w-0" aria-busy={loading && Boolean(base)}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold text-slate-100">{base ?? symbol} · Фьючерсы на CoinGlass</h3>
        {result?.snapshot && <p className="mt-1 text-[11px] text-slate-500">Получено {time(result.snapshot.receivedAt)} · {result.snapshot.markets.length} контрактов</p>}
      </div>
      <div className="flex items-center gap-3 text-xs text-slate-400">
        {base && <a href={`https://www.coinglass.com/currencies/${encodeURIComponent(base)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center gap-1.5 hover:text-slate-100">Открыть на CoinGlass <ExternalLink size={13} /></a>}
        {base && result?.status !== "not-configured" && <button type="button" aria-label="Обновить данные CoinGlass" title="Обновить данные CoinGlass" className="grid size-8 place-items-center rounded border border-line hover:bg-surface hover:text-slate-100 disabled:opacity-40" disabled={loading} onClick={() => { setLoading(true); setAttempt(value => value + 1); }}><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>}
      </div>
    </div>
    {!base || result && result.status !== "ready" ? <p role="status" className="mt-4 text-xs text-slate-400">{messages[result?.status ?? "not-covered"]}{result?.snapshot ? " Показан последний сохранённый снимок." : ""}</p> : null}
    {base && loading && !result && <p role="status" className="mt-4 text-xs text-slate-500">Загрузка данных CoinGlass…</p>}
    {result?.snapshot && <MarketSnapshot snapshot={result.snapshot} />}
  </div>;
});

const totals = [
  ["Открытый интерес", "openInterest"], ["Оборот · 24ч", "volume"], ["Покупки по рынку", "buyVolume"],
  ["Продажи по рынку", "sellVolume"], ["Ликвидации лонгов · 24ч", "longLiquidations"], ["Ликвидации шортов · 24ч", "shortLiquidations"]
] as const;
const columns = ["Биржа / контракт", "OI", "OI · 24ч", "Оборот · 24ч", "Фандинг", "Ликв. лонгов · 24ч", "Ликв. шортов · 24ч"];

function MarketSnapshot({ snapshot }: { snapshot: CoinGlassSnapshot }) {
  const { markets } = snapshot;
  const [id, setId] = useState(snapshot.binanceId);
  const active = markets.find(market => market.id === id) ?? markets.find(market => market.id === snapshot.binanceId)!;
  return <>
    <h4 className="mt-5 text-xs font-semibold text-slate-200">Сумма по доступным контрактам</h4>
    <dl className="mt-1 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6">
      {totals.map(([label, field]) => {
        const values = markets.flatMap(market => market[field] === null ? [] : [market[field]]);
        const sum = values.length ? values.reduce((sum, value) => sum + value, 0) : null;
        return <div key={field} className="min-w-0 border-b border-line py-3 pr-3">
          <dt className="text-[11px] text-slate-500">{label}</dt>
          <dd className="mt-1 break-words text-sm font-medium tabular-nums text-slate-200">{usd(sum)}</dd>
          {values.length < markets.length && <dd className="mt-0.5 text-[10px] text-slate-500">Данные {values.length} из {markets.length}</dd>}
        </div>;
      })}
    </dl>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-xs font-semibold text-slate-200">Данные контракта</h4>
      <select aria-label="Контракт CoinGlass" value={active.id} onChange={event => setId(event.target.value)} className="h-8 max-w-full rounded border border-line bg-panel px-2 text-xs text-slate-200">
        {markets.map(market => <option value={market.id} key={market.id}>{market.exchange} · {market.instrument}</option>)}
      </select>
    </div>
    <ContractFigures market={active} />
    <div role="region" aria-label="Контракты по биржам" tabIndex={0} className="mt-6 max-h-[22rem] overflow-auto rounded border border-line">
      <table aria-label="Фьючерсные контракты CoinGlass" className="w-full min-w-max text-right text-xs tabular-nums">
        <thead className="sticky top-0 z-10 bg-panel text-[11px] text-slate-500"><tr>
          {columns.map((column, index) => <th key={column} scope="col" className={`border-b border-line px-3 py-2 font-medium ${index === 0 ? "text-left" : ""}`}>{column}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-line text-slate-300">
          {markets.map(market => <tr key={market.id} className={market.id === active.id ? "bg-surface" : "hover:bg-surface/60"}>
            <th scope="row" className="px-3 py-2 text-left font-normal"><button type="button" aria-pressed={market.id === active.id} onClick={() => setId(market.id)} className="hover:text-slate-100">{market.exchange} <span className="ml-1 text-slate-500">{market.instrument}</span></button></th>
            <td className="px-3 py-2">{usd(market.openInterest)}</td><td className={`px-3 py-2 ${changeColor(market.openInterestChange)}`}>{formatChange(market.openInterestChange)}</td>
            <td className="px-3 py-2">{usd(market.volume)}</td><td className="px-3 py-2">{percent(market.funding)}</td>
            <td className="px-3 py-2">{usd(market.longLiquidations)}</td><td className="px-3 py-2">{usd(market.shortLiquidations)}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
  </>;
}

function ContractFigures({ market }: { market: CoinGlassMarket }) {
  const [base, quote] = market.pair.split("/");
  const amount = (value: number | null, unit?: string, compact = false) =>
    value === null ? "—" : [formatValue(value, compact ? 2 : 10, compact), unit].filter(Boolean).join(" ");
  const rows = [
    ["Последняя цена", amount(market.price, quote)], ["Индексная цена", amount(market.index, quote)],
    ["Цена к индексу", formatChange(percentBetween(market.price, market.index))], ["Изменение цены · 24ч", formatChange(market.priceChange)],
    ["Открытый интерес", usd(market.openInterest)], ["OI в базовых единицах", amount(market.openInterestQuantity, base, true)],
    ["Изменение OI · 24ч", formatChange(market.openInterestChange)], ["OI / оборот", ratio(market.oiVolumeRatio)],
    ["Изменение OI / оборота · 24ч", formatChange(market.oiVolumeRatioChange)], ["Фандинг", percent(market.funding)],
    ["Следующий фандинг", time(market.nextFunding)], ["Оборот · 24ч", usd(market.volume)],
    ["Изменение оборота · 24ч", formatChange(market.volumeChange)], ["Покупки по рынку", usd(market.buyVolume)],
    ["Продажи по рынку", usd(market.sellVolume)], ["Покупки · число сделок", formatValue(market.buyCount, 1, true)],
    ["Продажи · число сделок", formatValue(market.sellCount, 1, true)], ["Ликвидации лонгов · 24ч", usd(market.longLiquidations)],
    ["Ликвидации шортов · 24ч", usd(market.shortLiquidations)]
  ];
  return <dl className="mt-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
    {rows.map(([label, value]) => <div key={label} className="min-w-0 border-b border-line py-2.5 pr-3">
      <dt className="text-[11px] text-slate-500">{label}</dt><dd className="mt-1 break-words text-[13px] tabular-nums text-slate-200">{value}</dd>
    </div>)}
  </dl>;
}
