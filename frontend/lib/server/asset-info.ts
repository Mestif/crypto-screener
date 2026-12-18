export type ExchangeAsset = {
  symbol: string;
  baseAsset: string;
  contractType: string;
  underlyingType?: string;
  underlyingSubType?: string[];
};

export type AssetInfo = {
  schemaVersion: 2;
  symbol: string;
  title: string;
  extract: string;
  url: string;
  website?: string;
  source: string;
  assetClass: string;
  categories: string[];
  status: "available" | "fallback" | "ambiguous" | "unavailable";
  updatedAt: number;
  identification: "registry" | "candidate" | "unresolved";
  providerStatus: "available" | "offline" | "local";
  baseSymbol: string;
  priceMultiplier: number;
  descriptionSource: string;
  fullDescription?: string;
  coinId?: string;
  genesisDate?: string;
  marketUpdatedAt?: number;
  links: Array<{ label: string; url: string }>;
  contracts: Array<{ network: string; address: string }>;
  fundamentals?: {
    marketCap: number | null; rank: number | null; fdv: number | null;
    circulating: number | null; total: number | null; max: number | null; unlimited: boolean;
    ath: number | null; athDate?: string; atl: number | null; atlDate?: string;
  };
  profile?: { industry?: string; country?: string; exchange?: string; ipoDate?: string; benchmark?: string; kind?: string };
};

type KnownAsset = { name: string; description: string; geckoId?: string; website?: string };
const cryptoAssets: Record<string, KnownAsset> = {
  BTC: { name: "Bitcoin", geckoId: "bitcoin", description: "Децентрализованная платежная сеть и криптовалюта с ограниченной эмиссией 21 млн BTC. Консенсус Proof of Work.", website: "https://bitcoin.org" },
  ETH: { name: "Ethereum", geckoId: "ethereum", description: "Блокчейн для смарт-контрактов, DeFi и выпуска токенов. ETH используется для оплаты транзакций и обеспечения сети через стейкинг.", website: "https://ethereum.org" },
  SOL: { name: "Solana", geckoId: "solana", description: "Блокчейн для приложений, платежей и торговли с высокой пропускной способностью. SOL используется для комиссий и стейкинга.", website: "https://solana.com" },
  BNB: { name: "BNB", geckoId: "binancecoin", description: "Нативный актив экосистемы BNB Chain. Используется для комиссий, стейкинга и приложений сети.", website: "https://www.bnbchain.org" },
  XRP: { name: "XRP", geckoId: "ripple", description: "Нативный актив XRP Ledger, сети для платежей и передачи стоимости.", website: "https://xrpl.org" },
  DOGE: { name: "Dogecoin", geckoId: "dogecoin", description: "Криптовалюта, возникшая как мем-проект, с собственной сетью Proof of Work.", website: "https://dogecoin.com" },
  ADA: { name: "Cardano", geckoId: "cardano", description: "Блокчейн Proof of Stake для смарт-контрактов. ADA используется для комиссий и стейкинга." },
  AVAX: { name: "Avalanche", geckoId: "avalanche-2", description: "Платформа смарт-контрактов и специализированных блокчейнов. AVAX используется для комиссий и стейкинга." },
  LINK: { name: "Chainlink", geckoId: "chainlink", description: "Сеть оракулов, передающая внешние данные в смарт-контракты. LINK используется в экономике сети." },
  DOT: { name: "Polkadot", geckoId: "polkadot", description: "Сеть взаимодействующих блокчейнов. DOT используется для стейкинга и управления." },
  LTC: { name: "Litecoin", geckoId: "litecoin", description: "Криптовалюта с сетью Proof of Work, созданная для переводов и платежей." },
  BCH: { name: "Bitcoin Cash", geckoId: "bitcoin-cash", description: "Криптовалюта, возникшая после разделения сети Bitcoin и ориентированная на платежи." },
  UNI: { name: "Uniswap", geckoId: "uniswap", description: "Токен управления протоколом децентрализованного обмена Uniswap." },
  AAVE: { name: "Aave", geckoId: "aave", description: "Токен управления протоколом децентрализованного кредитования Aave." },
  NEAR: { name: "NEAR Protocol", geckoId: "near", description: "Блокчейн для смарт-контрактов с масштабированием через шардинг." },
  ATOM: { name: "Cosmos Hub", geckoId: "cosmos", description: "Актив Cosmos Hub, части экосистемы взаимодействующих блокчейнов Cosmos." },
  SUI: { name: "Sui", geckoId: "sui", description: "Блокчейн для приложений на языке Move. SUI используется для комиссий и стейкинга." },
  ARB: { name: "Arbitrum", geckoId: "arbitrum", description: "Токен управления экосистемой Arbitrum, решения масштабирования Ethereum." },
  OP: { name: "Optimism", geckoId: "optimism", description: "Токен управления Optimism, экосистемой решений масштабирования Ethereum." },
  PEPE: { name: "Pepe", geckoId: "pepe", description: "Мем-токен в сети Ethereum, связанный с образом Pepe." },
  SHIB: { name: "Shiba Inu", geckoId: "shiba-inu", description: "Мем-токен и экосистема приложений Shiba Inu, включая сеть Shibarium." },
  BONK: { name: "Bonk", geckoId: "bonk", description: "Мем-токен экосистемы Solana." },
  WIF: { name: "dogwifhat", geckoId: "dogwifcoin", description: "Мем-токен в сети Solana." },
  TRX: { name: "TRON", geckoId: "tron", description: "Блокчейн для смарт-контрактов, платежей и обращения цифровых активов." },
  TON: { name: "Toncoin", geckoId: "the-open-network", description: "Нативный актив блокчейна The Open Network для приложений и платежей." },
  FIL: { name: "Filecoin", geckoId: "filecoin", description: "Сеть децентрализованного хранения данных. FIL используется для расчетов и обеспечения участников." },
  INJ: { name: "Injective", geckoId: "injective-protocol", description: "Блокчейн для финансовых приложений и децентрализованной торговли." },
  NFP: { name: "NFPrompt", geckoId: "nfprompt", description: "Токен платформы NFPrompt для создания и обращения цифрового контента." },
  BAT: { name: "Basic Attention Token", geckoId: "basic-attention-token", description: "Токен рекламной экосистемы Brave. Используется для вознаграждений пользователям и авторам контента.", website: "https://basicattentiontoken.org" },
  APT: { name: "Aptos", geckoId: "aptos", description: "Блокчейн для приложений и смарт-контрактов на языке Move. APT используется для комиссий, стейкинга и управления сетью." },
  HBAR: { name: "Hedera", geckoId: "hedera-hashgraph", description: "Нативный актив публичной сети Hedera, использующей консенсус hashgraph. HBAR служит для оплаты операций и обеспечения сети." },
  ICP: { name: "Internet Computer", geckoId: "internet-computer", description: "Сеть для исполнения приложений и хранения данных в распределенной инфраструктуре. ICP используется в экономике и управлении сети." },
  TAO: { name: "Bittensor", geckoId: "bittensor", description: "Актив сети Bittensor, объединяющей участников, предоставляющих услуги машинного обучения в специализированных подсетях." },
  LDO: { name: "Lido DAO", geckoId: "lido-dao", description: "Токен управления протоколом ликвидного стейкинга Lido." },
  ONDO: { name: "Ondo", geckoId: "ondo-finance", description: "Токен управления экосистемой Ondo, развивающей продукты на основе токенизированных финансовых активов." },
  ENA: { name: "Ethena", geckoId: "ethena", description: "Токен управления протоколом Ethena, связанным с синтетическим долларом USDe." },
  RENDER: { name: "Render", geckoId: "render-token", description: "Токен сети распределенных вычислений Render, используемой для рендеринга и задач с графическими процессорами." },
  RUNE: { name: "THORChain", geckoId: "thorchain", description: "Нативный актив THORChain, сети для обмена активами между блокчейнами. Используется для обеспечения сети и расчетов в пулах." },
  SEI: { name: "Sei", geckoId: "sei-network", description: "Нативный актив блокчейна Sei для приложений и торговли. Используется для комиссий и стейкинга." }
};

const traditionalAssets: Record<string, KnownAsset> = {
  NVDA: { name: "NVIDIA", description: "Американская технологическая компания: графические процессоры, ускорители ИИ и оборудование для дата-центров.", website: "https://www.nvidia.com" },
  TSLA: { name: "Tesla", description: "Американская компания, производящая электромобили, системы хранения энергии и солнечное оборудование.", website: "https://www.tesla.com" },
  AAPL: { name: "Apple", description: "Производитель iPhone, Mac и других устройств, программного обеспечения и цифровых сервисов.", website: "https://www.apple.com" },
  MSFT: { name: "Microsoft", description: "Разработчик программного обеспечения и облачной платформы Azure, владелец экосистемы Windows и Microsoft 365.", website: "https://www.microsoft.com" },
  AMZN: { name: "Amazon", description: "Компания электронной торговли и облачных сервисов AWS.", website: "https://www.amazon.com" },
  GOOGL: { name: "Alphabet", description: "Материнская компания Google: поиск, реклама, YouTube и облачные сервисы.", website: "https://abc.xyz" },
  META: { name: "Meta Platforms", description: "Компания, развивающая Facebook, Instagram, WhatsApp и технологии виртуальной реальности.", website: "https://about.meta.com" },
  AMD: { name: "Advanced Micro Devices", description: "Разработчик процессоров, графических чипов и ускорителей для компьютеров и дата-центров.", website: "https://www.amd.com" },
  INTC: { name: "Intel", description: "Разработчик и производитель процессоров и другой полупроводниковой продукции.", website: "https://www.intel.com" },
  MU: { name: "Micron Technology", description: "Производитель оперативной и флеш-памяти для компьютеров, серверов и электроники.", website: "https://www.micron.com" },
  SNDK: { name: "SanDisk", description: "Производитель флеш-памяти и устройств хранения данных.", website: "https://www.sandisk.com" },
  COIN: { name: "Coinbase", description: "Американская компания, предоставляющая услуги торговли и хранения криптоактивов.", website: "https://www.coinbase.com" },
  CRCL: { name: "Circle", description: "Финансовая технологическая компания, эмитент стейблкоина USDC.", website: "https://www.circle.com" },
  MSTR: { name: "Strategy", description: "Компания программного обеспечения и корпоративный держатель Bitcoin.", website: "https://www.strategy.com" },
  SOXL: { name: "Direxion Daily Semiconductor Bull 3X", description: "Биржевой фонд с целевым трехкратным дневным результатом индекса полупроводникового сектора. Эффект плеча относится к дневной доходности." },
  XAU: { name: "Золото", description: "Драгоценный металл, используемый как резервный и инвестиционный актив, а также в промышленности." },
  XAG: { name: "Серебро", description: "Драгоценный и промышленный металл, применяемый в электронике, солнечных панелях и инвестиционных продуктах." },
  WTI: { name: "Нефть WTI", description: "West Texas Intermediate, эталон легкой малосернистой нефти для североамериканского рынка." },
  BRENTOIL: { name: "Нефть Brent", description: "Brent, международный нефтяной эталон, используемый при ценообразовании поставок нефти." },
  USOIL: { name: "Нефть WTI", description: "Американский нефтяной ориентир West Texas Intermediate." },
  NATGAS: { name: "Природный газ", description: "Энергетический товар, используемый для отопления, выработки электроэнергии и в промышленности." }
};

export function classifyAsset(exchange: ExchangeAsset): string {
  const type = exchange.underlyingType?.toUpperCase();
  if (type?.includes("EQUITY")) return "Акция / фонд";
  if (type === "COMMODITY") return "Товар";
  if (type === "FX" || type === "FOREX") return "Валютный инструмент";
  if (type?.includes("INDEX")) return "Индекс";
  if (exchange.contractType === "TRADIFI_PERPETUAL") return "TradFi";
  return type && type !== "COIN" ? type : "Криптовалюта";
}

export function assetIdentity(exchange: ExchangeAsset): { base: string; multiplier: number } {
  const base = exchange.baseAsset.toUpperCase();
  const bundles: Record<string, string> = { "1000PEPE": "PEPE", "1000SHIB": "SHIB", "1000BONK": "BONK" };
  return classifyAsset(exchange) === "Криптовалюта" && bundles[base]
    ? { base: bundles[base], multiplier: 1000 } : { base, multiplier: 1 };
}

export function fallbackAssetInfo(exchange: ExchangeAsset, status?: AssetInfo["status"]): AssetInfo {
  const assetClass = classifyAsset(exchange);
  const { base, multiplier } = assetIdentity(exchange);
  const known = (assetClass === "Криптовалюта" ? cryptoAssets : traditionalAssets)[base];
  return {
    schemaVersion: 2, symbol: exchange.symbol,
    title: known?.name ?? exchange.baseAsset,
    extract: known?.description ?? `Базовый актив ${exchange.baseAsset}. Класс инструмента: ${assetClass.toLowerCase()}. Проверенное описание пока недоступно.`,
    url: known?.website ?? "",
    source: known ? "CryptoWatcher · справочник" : "Binance · параметры контракта",
    assetClass,
    categories: exchange.underlyingSubType ?? [],
    status: status ?? (known ? "fallback" : "unavailable"),
    updatedAt: Date.now(),
    identification: known ? "registry" : "unresolved", providerStatus: "local",
    baseSymbol: base, priceMultiplier: multiplier, descriptionSource: known ? "CryptoWatcher" : "Binance",
    coinId: known?.geckoId,
    links: known?.website ? [{ label: "Официальный сайт", url: known.website }] : [], contracts: [],
    profile: assetClass === "Акция / фонд" && known ? { kind: base === "SOXL" ? "ETF · дневное плечо 3×" : "Компания" } :
      assetClass === "Товар" && known ? { benchmark: known.name } : undefined
  };
}

type Coin = { id: string; symbol: string; name: string };
type CoinDetail = Coin & {
  description?: { en?: string }; categories?: string[]; genesis_date?: string; last_updated?: string;
  platforms?: Record<string, string>;
  links?: { homepage?: string[]; whitepaper?: string; blockchain_site?: string[]; twitter_screen_name?: string; repos_url?: { github?: string[] } };
  market_cap_rank?: number;
  market_data?: {
    market_cap?: { usd?: number }; fully_diluted_valuation?: { usd?: number }; market_cap_rank?: number;
    circulating_supply?: number; total_supply?: number; max_supply?: number; max_supply_infinite?: boolean;
    ath?: { usd?: number }; ath_date?: { usd?: string }; atl?: { usd?: number }; atl_date?: { usd?: string }; last_updated?: string;
  };
};
type CacheEntry = { until: number; value: AssetInfo };
const summaries = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<AssetInfo>>();
let catalog: { until: number; coins: Coin[] } | undefined;
let catalogRequest: Promise<Coin[]> | undefined;
let providerPausedUntil = 0;

export function selectCoin(coins: Coin[], base: string): Coin | undefined {
  const exact = coins.filter(coin => coin.symbol.toUpperCase() === base.toUpperCase());
  return exact.length === 1 ? exact[0] : undefined;
}

async function traditionalInfo(exchange: ExchangeAsset, fallback: AssetInfo): Promise<AssetInfo> {
  const value = { ...fallback, status: fallback.status === "fallback" ? "available" as const : fallback.status };
  if (fallback.assetClass !== "Акция / фонд" || fallback.identification !== "registry") return value;
  const sectors: Record<string, string> = {
    NVDA: "Полупроводники", TSLA: "Электромобили и энергетика", AAPL: "Устройства и сервисы", MSFT: "ПО и облачные сервисы",
    AMZN: "Электронная торговля и облачные сервисы", GOOGL: "Интернет и реклама", META: "Социальные платформы",
    AMD: "Полупроводники", INTC: "Полупроводники", MU: "Память и полупроводники", SNDK: "Хранение данных",
    COIN: "Криптоинфраструктура", CRCL: "Цифровые платежи", MSTR: "ПО и Bitcoin", SOXL: "Полупроводники · ETF"
  };
  value.profile = { ...fallback.profile, industry: sectors[exchange.baseAsset], country: "US", exchange: exchange.baseAsset === "CRCL" ? "NYSE" : exchange.baseAsset === "SOXL" ? "NYSE Arca" : "NASDAQ" };
  const token = process.env.FINNHUB_API_KEY;
  if (!token) return value;
  try {
    const response = await fetch(`https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(exchange.baseAsset)}`, {
      headers: { "X-Finnhub-Token": token }, signal: AbortSignal.timeout(4000), cache: "no-store"
    });
    if (!response.ok) return value;
    const profile = await response.json() as { ticker?: string; country?: string; exchange?: string; finnhubIndustry?: string; ipo?: string; weburl?: string };
    if (profile.ticker !== exchange.baseAsset) return value;
    return { ...value, source: "CryptoWatcher + Finnhub", profile: {
      ...value.profile, country: profile.country || value.profile.country, exchange: profile.exchange || value.profile.exchange,
      industry: profile.finnhubIndustry || value.profile.industry, ipoDate: validAssetDate(profile.ipo)
    } };
  } catch { return value; }
}

async function gecko<T>(path: string): Promise<T> {
  if (Date.now() < providerPausedUntil) throw new Error("CoinGecko temporarily unavailable");
  const apiKey = process.env.COINGECKO_DEMO_API_KEY;
  const response = await fetch(`https://api.coingecko.com/api/v3${path}`, {
    headers: { Accept: "application/json", ...(apiKey ? { "x-cg-demo-api-key": apiKey } : {}) },
    signal: AbortSignal.timeout(4000), cache: "no-store"
  });
  if (!response.ok) {
    if (response.status === 429) providerPausedUntil = Date.now() + 300_000;
    throw new Error(`CoinGecko: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

async function coinCatalog(): Promise<Coin[]> {
  if (catalog && catalog.until > Date.now()) return catalog.coins;
  if (catalogRequest) return catalogRequest;
  catalogRequest = gecko<Coin[]>("/coins/list").then(coins => {
    if (!Array.isArray(coins)) throw new Error("Invalid CoinGecko catalog");
    const valid = coins.filter(coin => typeof coin?.id === "string" && typeof coin.symbol === "string" && typeof coin.name === "string");
    catalog = { coins: valid, until: Date.now() + 86_400_000 };
    return valid;
  }).finally(() => { catalogRequest = undefined; });
  return catalogRequest;
}

function cleanDescription(html: string, limit = 900): string {
  const text = html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const sentence = cut.lastIndexOf(". ");
  return sentence > 300 ? cut.slice(0, sentence + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

async function resolveInfo(exchange: ExchangeAsset): Promise<AssetInfo> {
  const fallback = fallbackAssetInfo(exchange);
  if (fallback.assetClass !== "Криптовалюта") return traditionalInfo(exchange, fallback);
  const { base } = assetIdentity(exchange);
  const known = cryptoAssets[base];
  try {
    const matches = known?.geckoId ? [] : (await coinCatalog()).filter(coin => coin.symbol.toUpperCase() === base);
    const coin = known?.geckoId ? { id: known.geckoId } : selectCoin(matches, base);
    if (!coin) return { ...fallback, status: matches.length ? "ambiguous" : "unavailable" };
    const detail = await gecko<CoinDetail>(`/coins/${encodeURIComponent(coin.id)}?localization=false&tickers=false&market_data=true&sparkline=false`);
    if (detail.id !== coin.id || detail.symbol?.toUpperCase() !== base) return { ...fallback, status: "ambiguous" };
    const extract = cleanDescription(detail.description?.en ?? "");
    const data = detail.market_data;
    const url = `https://www.coingecko.com/en/coins/${detail.id}`;
    const links: AssetInfo["links"] = [];
    const add = (label: string, value?: string) => { const safe = safeAssetUrl(value); if (safe && !links.some(link => link.url === safe)) links.push({ label, url: safe }); };
    add("Официальный сайт", detail.links?.homepage?.find(value => safeAssetUrl(value)));
    add("Whitepaper", detail.links?.whitepaper);
    add("GitHub", detail.links?.repos_url?.github?.[0]);
    for (const [index, explorer] of (detail.links?.blockchain_site ?? []).filter(value => safeAssetUrl(value)).slice(0, 3).entries()) add(`Обозреватель ${index + 1}`, explorer);
    if (/^[A-Za-z0-9_]{1,30}$/.test(detail.links?.twitter_screen_name ?? "")) add("X / Twitter", `https://x.com/${detail.links!.twitter_screen_name}`);
    add("CoinGecko", url);
    const marketTime = Date.parse(data?.last_updated ?? detail.last_updated ?? "");
    return {
      ...fallback, title: detail.name || fallback.title, extract: known?.description ?? (extract || fallback.extract),
      fullDescription: cleanDescription(detail.description?.en ?? "", 6000) || undefined, descriptionSource: known ? "CryptoWatcher" : "CoinGecko",
      source: known ? "CryptoWatcher + CoinGecko" : "CoinGecko", status: "available", providerStatus: "available",
      identification: known ? "registry" : "candidate", coinId: detail.id, url, links,
      website: links.find(link => link.label === "Официальный сайт")?.url,
      categories: detail.categories?.filter(category => typeof category === "string").slice(0, 5) ?? fallback.categories,
      genesisDate: validAssetDate(detail.genesis_date),
      marketUpdatedAt: Number.isFinite(marketTime) ? marketTime : undefined,
      contracts: Object.entries(detail.platforms ?? {}).filter(([network, address]) => network && typeof address === "string" && address.length > 0 && address.length < 200).map(([network, address]) => ({ network, address })).slice(0, 12),
      fundamentals: data ? {
        marketCap: assetNumber(data.market_cap?.usd), rank: assetNumber(data.market_cap_rank ?? detail.market_cap_rank),
        fdv: assetNumber(data.fully_diluted_valuation?.usd), circulating: assetNumber(data.circulating_supply),
        total: assetNumber(data.total_supply), max: assetNumber(data.max_supply), unlimited: data.max_supply_infinite === true,
        ath: assetNumber(data.ath?.usd), athDate: validAssetDate(data.ath_date?.usd),
        atl: assetNumber(data.atl?.usd), atlDate: validAssetDate(data.atl_date?.usd)
      } : undefined
    };
  } catch {
    return { ...fallback, providerStatus: "offline" };
  }
}

export async function getAssetInfo(exchange: ExchangeAsset, refresh = false): Promise<AssetInfo> {
  const key = `${exchange.symbol}:${exchange.contractType}:${exchange.underlyingType ?? ""}`;
  const cached = summaries.get(key);
  if (cached && cached.until > Date.now() && !refresh) return cached.value;
  const existing = pending.get(key);
  if (existing) return existing;
  const operation = resolveInfo(exchange).then(value => {
    if (value.providerStatus === "offline" && cached?.value.fundamentals) value = { ...cached.value, providerStatus: "offline" };
    if (summaries.size >= 500) summaries.delete(summaries.keys().next().value!);
    summaries.set(key, { value, until: Date.now() + (value.providerStatus === "offline" ? 300_000 : value.assetClass === "Криптовалюта" ? 1_800_000 : 86_400_000) });
    return value;
  }).finally(() => pending.delete(key));
  pending.set(key, operation);
  return operation;
}

export function assetNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function validAssetDate(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 && Number.isFinite(Date.parse(value)) ? value : undefined;
}

export function safeAssetUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url.toString() : undefined;
  } catch { return undefined; }
}
