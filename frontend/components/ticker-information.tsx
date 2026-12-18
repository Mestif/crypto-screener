"use client";

import { Check, ChevronDown, Copy, ExternalLink, RefreshCw, ShieldCheck, ShieldQuestion } from "lucide-react";
import { useEffect, useState } from "react";
import { CoinGlassPanel } from "@/components/coinglass-panel";
import type { AssetInfo } from "@/lib/server/asset-info";
import { countdown, currentSession, formatChange, formatValue, nullableNumber, oiChange, percentBetween, type ContractInfo, type SymbolInfo } from "@/lib/ticker-details";

type Props = {
  symbol: string;
  info: SymbolInfo | null;
  asset: AssetInfo | null;
  assetState: "loading" | "ready" | "error";
  onRefreshAsset: () => void;
  onRefreshMarket: () => void;
  error: string | null;
  lastPrice: number | null;
  natr: number | null;
  openInterest: SymbolInfo["openInterest"];
  points: SymbolInfo["openInterestHistory"];
  contract: ContractInfo | null;
};
const tabs = [{ id: "overview", name: "Обзор" }, { id: "market", name: "Рынок" }, { id: "contract", name: "Контракт" }, { id: "coinglass", name: "CoinGlass" }, { id: "links", name: "Ссылки" }] as const;
type Tab = typeof tabs[number]["id"];
const sessionNames: Record<string, string> = { REGULAR: "Основная сессия", PRE_MARKET: "Премаркет", AFTER_MARKET: "Постмаркет", OVERNIGHT: "Ночная сессия", NO_TRADING: "Базовый рынок закрыт" };

export function TickerInformation(props: Props) {
  const { asset, assetState, info, symbol, contract, lastPrice, openInterest, points } = props;
  const [tab, setTab] = useState<Tab>("overview");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => setTab("overview"), [symbol]);
  const exchange = info?.exchange;
  const tradfi = Boolean(exchange?.contractType === "TRADIFI_PERPETUAL" || asset?.assetClass && asset.assetClass !== "Криптовалюта");
  const funding = nullableNumber(info?.premium?.lastFundingRate);
  const mark = nullableNumber(info?.premium?.markPrice);
  const index = nullableNumber(info?.premium?.indexPrice);
  const oi = nullableNumber(openInterest?.openInterest);
  const session = currentSession(contract?.sessions ?? [], now);
  const base = exchange?.baseAsset ?? asset?.baseSymbol ?? symbol.replace(/USDT$/, "");
  const funds = asset?.fundamentals;
  const verified = asset?.identification === "registry";
  const onTabKeyDown = (event: React.KeyboardEvent, position: number) => {
    const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = tabs[(position + delta + tabs.length) % tabs.length].id;
    setTab(next);
    document.getElementById(`ticker-tab-${next}`)?.focus();
  };

  return <section aria-label="Информация о тикере" className="border-t border-line bg-panel/35">
    <div className="sticky top-16 z-30 flex h-12 items-center justify-between gap-2 border-b border-line bg-panel px-3 sm:px-5">
      <nav aria-label="Разделы информации" role="tablist" className="flex h-full min-w-0 gap-1 overflow-x-auto sm:gap-4">
        {tabs.map((item, position) => <button key={item.id} id={`ticker-tab-${item.id}`} role="tab" aria-selected={tab === item.id} aria-controls={`ticker-panel-${item.id}`} tabIndex={tab === item.id ? 0 : -1} onKeyDown={event => onTabKeyDown(event, position)} onClick={() => setTab(item.id)} className={`h-full shrink-0 border-b-2 px-2 text-xs font-medium outline-none focus-visible:bg-surface ${tab === item.id ? "border-slate-300 text-slate-100" : "border-transparent text-slate-500 hover:text-slate-200"}`}>{item.name}</button>)}
      </nav>
      <span className="hidden shrink-0 text-[10px] text-slate-500 sm:block">{tab === "coinglass" ? "CoinGlass" : tab === "overview" || tab === "links" ? asset?.source ?? "Описание актива" : "Binance Futures"}</span>
    </div>

    <div role="tabpanel" id={`ticker-panel-${tab}`} aria-labelledby={`ticker-tab-${tab}`} className="mx-auto min-h-[290px] max-w-[1800px] px-4 py-6 sm:px-6">
      {tab === "overview" && <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:gap-12">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold text-slate-100">{asset?.title ?? symbol}</h2><span className="rounded border border-line px-2 py-0.5 text-[10px] text-slate-400">{asset?.assetClass ?? "Фьючерс"}</span></div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
            {verified ? <ShieldCheck size={13} /> : <ShieldQuestion size={13} />}
            <span>{verified ? "Сопоставлено в справочнике" : asset?.identification === "candidate" ? "Автоматическое совпадение тикера" : "Сопоставление не подтверждено"}</span>
          </div>
          {asset?.identification === "candidate" && <p className="mt-2 text-[11px] leading-5 text-slate-500">Данные найдены по символу. Проверьте название проекта и адрес контракта.</p>}
          <p className="mt-4 max-w-[760px] text-[13px] leading-6 text-slate-300">{asset?.extract ?? (assetState === "loading" ? "Загрузка описания актива…" : "Описание этого актива пока недоступно.")}</p>
          {asset?.fullDescription && asset.fullDescription !== asset.extract && <details className="mt-3 text-xs text-slate-400"><summary className="inline-flex cursor-pointer list-none items-center gap-1.5 hover:text-slate-200"><ChevronDown size={13} />Описание источника · EN</summary><p className="mt-3 whitespace-pre-line text-xs leading-6 text-slate-400">{asset.fullDescription}</p></details>}
          {(asset?.categories?.length ?? 0) > 0 && <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-slate-500">{asset!.categories.map(category => <span key={category}>{category}</span>)}</div>}
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-[11px] text-slate-500">
            <span>Описание: {asset?.descriptionSource ?? asset?.source ?? "—"}</span>
            {asset?.updatedAt ? <span>Получено {dateLabel(asset.updatedAt, true)}</span> : null}
            <button type="button" aria-label="Обновить описание тикера" disabled={assetState === "loading"} onClick={props.onRefreshAsset} className="inline-flex items-center gap-1.5 hover:text-slate-200 disabled:opacity-40"><RefreshCw size={12} className={assetState === "loading" ? "animate-spin" : ""} />Обновить</button>
          </div>
          {asset?.providerStatus === "offline" || assetState === "error" ? <p role="status" className="mt-2 text-[11px] text-slate-500">Источник временно недоступен. Показаны сохраненные сведения.</p> : null}
          {asset?.status === "ambiguous" && <p className="mt-2 text-[11px] text-slate-500">Несколько проектов используют этот символ. Описание не выбрано.</p>}
        </div>

        <div className="min-w-0">
          <SectionTitle title={tradfi ? "Базовый инструмент" : "Капитализация и эмиссия"} detail={tradfi ? asset?.profile?.kind ?? asset?.assetClass : "Актив · USD"} />
          {tradfi ? <DataGrid rows={[
            { label: "Название", value: asset?.title ?? "—" }, { label: "Тип", value: asset?.profile?.kind ?? asset?.assetClass ?? "—" },
            { label: "Отрасль", value: asset?.profile?.industry ?? "—" }, { label: "Страна", value: asset?.profile?.country ?? "—" },
            { label: "Основная биржа", value: asset?.profile?.exchange ?? "—" }, { label: "Дата IPO", value: dateLabel(asset?.profile?.ipoDate) },
            ...(asset?.profile?.benchmark ? [{ label: "Эталон", value: asset.profile.benchmark }] : [])
          ]} /> : <>
            <DataGrid rows={[
              { label: "Капитализация", value: currency(funds?.marketCap, "USD", true) },
              { label: "Место в рейтинге", value: funds?.rank ? `#${funds.rank}` : "—" },
              { label: "FDV", value: currency(funds?.fdv, "USD", true), hint: "Оценка актива с учетом полной эмиссии" },
              { label: "В обращении", value: amount(funds?.circulating, asset?.baseSymbol, true) },
              { label: "Общая эмиссия", value: amount(funds?.total, asset?.baseSymbol, true) },
              { label: "Максимальная эмиссия", value: funds?.unlimited ? "Не ограничена" : amount(funds?.max, asset?.baseSymbol, true) },
              { label: "ATH актива", value: currency(funds?.ath, "USD"), sub: dateLabel(funds?.athDate) },
              { label: "ATL актива", value: currency(funds?.atl, "USD"), sub: dateLabel(funds?.atlDate) }
            ]} />
            {asset?.marketUpdatedAt && <p className="mt-2 text-[10px] text-slate-500">CoinGecko · обновлено {dateLabel(asset.marketUpdatedAt, true)}</p>}
          </>}
          <div className="mt-5"><SectionTitle title="Даты" /><DataGrid rows={[
            { label: tradfi ? "Листинг фьючерса" : "Листинг Binance Futures", value: dateLabel(exchange?.onboardDate) },
            ...(!tradfi ? [{ label: "Genesis date", value: dateLabel(asset?.genesisDate), hint: "Дата genesis из источника, если опубликована" }] : [])
          ]} /></div>
        </div>
      </div>}

      {tab === "market" && <>
        <div className="mb-4 flex items-center justify-between gap-3"><SectionTitle title="Рынок Binance Futures" detail={info?.updatedAt ? `Снимок ${dateLabel(info.updatedAt, true)}` : "Ожидание данных"} /><button type="button" aria-label="Обновить рыночные показатели" title="Обновить" onClick={props.onRefreshMarket} className="rounded p-2 text-slate-500 hover:bg-surface hover:text-slate-200"><RefreshCw size={14} /></button></div>
        {props.error && <p role="status" className="mb-4 text-xs text-slate-500">Часть рыночных данных временно недоступна. Отсутствующие значения отмечены прочерком.</p>}
        <DataGrid wide rows={[
          { label: "Последняя цена", value: currency(lastPrice, "USDT") }, { label: "Mark price", value: currency(mark, "USDT") },
          { label: "Index price", value: currency(index, "USDT") }, { label: "Last / Index", value: formatChange(percentBetween(lastPrice, index)) },
          { label: "Изменение 24ч", value: formatChange(nullableNumber(info?.ticker?.priceChangePercent)), change: nullableNumber(info?.ticker?.priceChangePercent) },
          { label: "Максимум 24ч", value: currency(nullableNumber(info?.ticker?.highPrice), "USDT") },
          { label: "Минимум 24ч", value: currency(nullableNumber(info?.ticker?.lowPrice), "USDT") },
          { label: "NATR 5m / 14", value: props.natr === null ? "—" : `${formatValue(props.natr, 2)}%` },
          { label: "Объем 24ч · USDT", value: currency(nullableNumber(info?.ticker?.quoteVolume), "USDT", true) },
          { label: `Объем 24ч · ${base}`, value: amount(nullableNumber(info?.ticker?.volume), base, true) },
          { label: "Сделок 24ч", value: formatValue(nullableNumber(info?.ticker?.count), 0, true) },
          { label: "Средневзвешенная цена", value: currency(nullableNumber(info?.ticker?.weightedAvgPrice), "USDT") }
        ]} />
        <div className="mt-8 grid gap-8 lg:grid-cols-2">
          <div><SectionTitle title="Funding" /><DataGrid rows={[
            { label: "Текущая ставка", value: funding === null ? "—" : `${formatValue(funding * 100, 4)}%` },
            { label: "До следующего начисления", value: countdown(info?.premium?.nextFundingTime, now) },
            { label: "Интервал", value: contract?.funding?.fundingIntervalHours ? `${contract.funding.fundingIntervalHours} ч` : "—" },
            { label: "Направление платежа", value: funding === null ? "—" : funding > 0 ? "Лонги → шорты" : funding < 0 ? "Шорты → лонги" : "Ставка 0%" }
          ]} /></div>
          <div><SectionTitle title="Открытый интерес" detail={openInterest?.time ? dateLabel(openInterest.time, true) : ""} /><DataGrid rows={[
            { label: "OI · базовые единицы", value: amount(oi, base, true) },
            { label: "OI · оценка USDT", value: currency(oi !== null && mark !== null ? oi * mark : null, "USDT", true), hint: "Текущий OI × Mark price" },
            { label: "Изменение OI · 5м", value: formatChange(oiChange(points, now, 300_000)), change: oiChange(points, now, 300_000) },
            { label: "Изменение OI · 1ч", value: formatChange(oiChange(points, now, 3_600_000)), change: oiChange(points, now, 3_600_000) }
          ]} /></div>
        </div>
      </>}

      {tab === "contract" && <div className="grid gap-8 xl:grid-cols-2 xl:gap-12">
        <div><SectionTitle title="Спецификация контракта" detail="Binance USDT-M" /><DataGrid rows={[
          { label: "Символ", value: symbol }, { label: "Тип контракта", value: exchange?.contractType === "PERPETUAL" || exchange?.contractType === "TRADIFI_PERPETUAL" ? "Бессрочный фьючерс" : exchange?.contractType ?? "—" },
          { label: "Базовый актив", value: base }, { label: "Расчеты / маржа", value: exchange ? `${exchange.quoteAsset} / ${exchange.marginAsset}` : "—" },
          { label: "Статус", value: exchange?.status ?? "—" }, { label: "Листинг", value: dateLabel(exchange?.onboardDate) },
          { label: "Шаг цены", value: filterValue(info, "PRICE_FILTER", "tickSize") }, { label: "Шаг количества", value: filterValue(info, "LOT_SIZE", "stepSize") },
          { label: "Мин. количество", value: filterValue(info, "LOT_SIZE", "minQty") }, { label: "Мин. сумма ордера · USDT", value: filterValue(info, "MIN_NOTIONAL", "notional") }
        ]} />
          {(asset?.priceMultiplier ?? 1) > 1 && <p className="mt-4 text-xs leading-5 text-slate-400">Цена {symbol} указана за {asset!.priceMultiplier.toLocaleString("en-US")} {asset!.baseSymbol}. Сведения об эмиссии относятся к самому токену.</p>}
        </div>
        <div><SectionTitle title={tradfi ? "Сессия базового рынка" : "Условия funding"} />
          {tradfi ? <>
            <DataGrid rows={[
              { label: "Текущая сессия", value: session.current ? sessionNames[session.current.type] ?? session.current.type : "—" },
              { label: "До смены сессии", value: countdown(session.current?.endTime ?? session.next?.startTime, now) },
              { label: "Следующая сессия", value: session.next ? sessionNames[session.next.type] ?? session.next.type : "—" },
              { label: "Начало", value: dateLabel(session.next?.startTime, true) }
            ]} />
            <p className="mt-4 text-xs leading-5 text-slate-500">Расписание относится к базовому рынку. Бессрочный контракт Binance торгуется отдельно от акции, фонда или товара.</p>
          </> : <DataGrid rows={[
            { label: "Интервал начисления", value: contract?.funding?.fundingIntervalHours ? `${contract.funding.fundingIntervalHours} ч` : "—" },
            { label: "Следующее начисление", value: dateLabel(info?.premium?.nextFundingTime, true) },
            { label: "Верхний предел ставки", value: percentage(nullableNumber(contract?.funding?.adjustedFundingRateCap)) },
            { label: "Нижний предел ставки", value: percentage(nullableNumber(contract?.funding?.adjustedFundingRateFloor)) }
          ]} />}
          <a className="mt-5 inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200" href={`https://www.binance.com/en/futures/${encodeURIComponent(symbol)}`} target="_blank" rel="noreferrer">Открыть инструмент на Binance<ExternalLink size={12} /></a>
        </div>
      </div>}

      {tab === "coinglass" && <CoinGlassPanel key={symbol} symbol={symbol} />}

      {tab === "links" && <div className="grid gap-8 xl:grid-cols-2 xl:gap-12">
        <div><SectionTitle title="Официальные ресурсы" /><div className="divide-y divide-line">
          {(asset?.links ?? []).map(link => <a key={link.url} className="flex items-center justify-between gap-4 py-3 text-xs text-slate-300 hover:text-slate-100" href={link.url} target="_blank" rel="noreferrer"><span>{link.label}</span><span className="flex min-w-0 items-center gap-2 text-slate-500"><span className="truncate">{hostLabel(link.url)}</span><ExternalLink size={13} className="shrink-0" /></span></a>)}
          {!(asset?.links?.length) && <p className="py-5 text-xs text-slate-500">Ссылки для этого актива пока не найдены.</p>}
        </div>{asset?.coinId && <p className="mt-4 text-[11px] text-slate-500">CoinGecko ID: {asset.coinId}</p>}</div>
        <div><SectionTitle title={tradfi ? "Источник сведений" : "Сети и адреса контрактов"} />
          {tradfi ? <p className="text-xs leading-6 text-slate-400">{asset?.source ?? "Binance"}. {asset?.profile?.kind?.startsWith("ETF") ? "Параметры фонда и его дневное плечо отличаются от условий фьючерса Binance." : "Параметры базового инструмента отделены от условий фьючерса Binance."}</p> : <div className="divide-y divide-line">{(asset?.contracts ?? []).map(item => <ContractAddress key={`${item.network}:${item.address}`} network={item.network} address={item.address} />)}{!asset?.contracts?.length && <p className="py-5 text-xs text-slate-500">Адреса токена не опубликованы в источнике. У нативных монет может не быть адреса контракта.</p>}</div>}
        </div>
      </div>}
    </div>
  </section>;
}

type Row = { label: string; value: string; hint?: string; sub?: string; change?: number | null };
function DataGrid({ rows, wide = false }: { rows: Row[]; wide?: boolean }) {
  return <dl className={`grid grid-cols-2 ${wide ? "md:grid-cols-3 xl:grid-cols-4" : ""}`}>{rows.map(row => <div key={row.label} className="min-w-0 border-b border-line py-3 pr-4"><dt title={row.hint} className="text-[11px] leading-4 text-slate-500">{row.label}</dt><dd className={`mt-1.5 break-words text-[13px] font-medium leading-5 ${row.change != null && row.change !== 0 ? row.change > 0 ? "text-emerald-300" : "text-red-300" : "text-slate-200"}`}>{row.value}</dd>{row.sub && row.sub !== "—" && <p className="mt-1 text-[10px] text-slate-500">{row.sub}</p>}</div>)}</dl>;
}
function SectionTitle({ title, detail }: { title: string; detail?: string }) { return <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-xs font-semibold text-slate-200">{title}</h3>{detail && <span className="text-[10px] text-slate-500">{detail}</span>}</div>; }
function ContractAddress({ network, address }: { network: string; address: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(timer); }, [copied]);
  return <div className="py-3"><div className="mb-1 text-xs font-medium capitalize text-slate-300">{network.replace(/-/g, " ")}</div><div className="flex items-start gap-3"><code className="min-w-0 flex-1 break-all text-[11px] leading-5 text-slate-500">{address}</code><button type="button" aria-label={`Скопировать адрес ${network}`} title={copied ? "Скопировано" : "Скопировать"} className="rounded p-1.5 text-slate-400 hover:bg-surface" onClick={() => { if (!navigator.clipboard) { setFailed(true); return; } void navigator.clipboard.writeText(address).then(() => { setCopied(true); setFailed(false); }).catch(() => setFailed(true)); }}>{copied ? <Check size={13} /> : <Copy size={13} />}</button></div>{failed && <p role="status" className="mt-1 text-[10px] text-slate-500">Выделите адрес и скопируйте его.</p>}</div>;
}
function currency(value: number | null | undefined, unit: string, compact = false) { const text = formatValue(value, compact ? 2 : 8, compact); return text === "—" ? text : `${text} ${unit}`; }
function amount(value: number | null | undefined, unit?: string, compact = false) { return currency(value, unit ?? "", compact).trim(); }
function percentage(value: number | null) { return value === null ? "—" : `${formatValue(value * 100, 4)}%`; }
function filterValue(info: SymbolInfo | null, filter: string, field: string) { return info?.exchange?.filters.find(item => item.filterType === filter)?.[field] ?? "—"; }
function dateLabel(value: string | number | null | undefined, time = false) { if (!value || !Number.isFinite(new Date(value).getTime())) return "—"; return new Date(value).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}) }); }
function hostLabel(url: string) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "Источник"; } }
