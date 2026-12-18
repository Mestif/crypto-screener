export type TelegramAlertType = "impulse" | "major" | "price";

type TelegramMessage = {
  parseMode?: "HTML";
  text: string;
};

type TelegramImpulseAlert = {
  changePercent: number;
  detectedAt: number;
  direction: "up" | "down";
  endPrice: number;
  major?: boolean;
  startPrice: number;
  symbol: string;
};

type TelegramPriceAlert = {
  createdAt: number;
  direction: "above" | "below";
  lastPrice: number;
  price: number;
  symbol: string;
};

export type TelegramSettings = {
  botToken: string;
  chatId: string;
  enabled: boolean;
  impulse: boolean;
  major: boolean;
  price: boolean;
};

export function defaultTelegramSettings(): TelegramSettings {
  return {
    botToken: "",
    chatId: "",
    enabled: false,
    impulse: true,
    major: true,
    price: true
  };
}

export function normalizeTelegramSettings(value: unknown): TelegramSettings {
  const candidate = value as Partial<TelegramSettings>;
  return {
    ...defaultTelegramSettings(),
    botToken: typeof candidate?.botToken === "string" ? candidate.botToken : "",
    chatId: typeof candidate?.chatId === "string" ? candidate.chatId : "",
    enabled: typeof candidate?.enabled === "boolean" ? candidate.enabled : false,
    impulse: typeof candidate?.impulse === "boolean" ? candidate.impulse : true,
    major: typeof candidate?.major === "boolean" ? candidate.major : true,
    price: typeof candidate?.price === "boolean" ? candidate.price : true
  };
}

export function telegramTypeEnabled(settings: TelegramSettings, type: TelegramAlertType): boolean {
  return settings.enabled && Boolean(settings[type]) && settings.chatId.trim().length > 0;
}

export function sendTelegramAlert(settings: TelegramSettings, type: TelegramAlertType, message: string | TelegramMessage) {
  if (!telegramTypeEnabled(settings, type)) {
    return;
  }
  const payload = typeof message === "string" ? { text: message } : message;
  void fetch("/api/alerts/telegram", {
    body: JSON.stringify({
      botToken: settings.botToken,
      chatId: settings.chatId,
      parseMode: payload.parseMode,
      text: payload.text
    }),
    headers: {
      "Content-Type": "application/json"
    },
    method: "POST"
  }).catch(() => undefined);
}

export function formatTelegramImpulseAlert(event: TelegramImpulseAlert): TelegramMessage {
  const positive = event.direction === "up";
  const icon = event.major ? "⚡️" : positive ? "🚀" : "🔻";
  const direction = positive ? "UP" : "DOWN";
  const title = event.major ? "BTC/ETH 1m IMPULSE" : "PRICE IMPULSE";
  const tone = positive ? "🟢" : "🔴";
  return {
    parseMode: "HTML",
    text: [
      `${icon} <b>${title}</b>`,
      "",
      `${tone} <b>${escapeHtml(event.symbol)}</b> · <b>${escapeHtml(formatSignedPercent(event.changePercent))}</b> · ${direction}`,
      `Entry: <code>${escapeHtml(formatPrice(event.startPrice))}</code>`,
      `Now:   <code>${escapeHtml(formatPrice(event.endPrice))}</code>`,
      `Window: <b>1 minute</b>`,
      "",
      `Binance USDT-M Futures`,
      `Time: ${escapeHtml(formatDateTime(event.detectedAt))}`
    ].join("\n")
  };
}

export function formatTelegramPriceAlert(event: TelegramPriceAlert): TelegramMessage {
  const above = event.direction === "above";
  const icon = above ? "🔔" : "🛎";
  const arrow = above ? "↑" : "↓";
  const crossed = above ? "crossed above" : "crossed below";
  return {
    parseMode: "HTML",
    text: [
      `${icon} <b>PRICE ALERT</b>`,
      "",
      `<b>${escapeHtml(event.symbol)}</b> ${arrow} ${crossed}`,
      `Level: <code>${escapeHtml(formatPrice(event.price))}</code>`,
      `Last:  <code>${escapeHtml(formatPrice(event.lastPrice))}</code>`,
      "",
      `Binance USDT-M Futures`,
      `Time: ${escapeHtml(formatDateTime(event.createdAt))}`
    ].join("\n")
  };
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

function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
    minute: "2-digit",
    month: "2-digit",
    second: "2-digit"
  }).format(new Date(timestamp));
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
