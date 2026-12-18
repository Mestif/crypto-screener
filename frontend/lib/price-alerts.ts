export type StoredPriceAlert = {
  id: string;
  price: number;
  direction: "above" | "below";
  triggered: boolean;
  enabled?: boolean;
  label?: string;
  createdAt?: number;
};

export type ManagedPriceAlert = StoredPriceAlert & { symbol: string };
export const alertsStoragePrefix = "screener.chart.alerts.v1";
export const objectsSyncEvent = "screener.chart.objects.sync";

export function isStoredPriceAlert(value: unknown): value is StoredPriceAlert {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<StoredPriceAlert>;
  return typeof item.id === "string" && typeof item.price === "number" && Number.isFinite(item.price) && item.price > 0 &&
    (item.direction === "above" || item.direction === "below") && typeof item.triggered === "boolean" &&
    (item.enabled === undefined || typeof item.enabled === "boolean");
}

export function shouldTriggerPriceAlert(alert: StoredPriceAlert, price: number): boolean {
  return alert.enabled !== false && !alert.triggered && Number.isFinite(price) && price > 0 &&
    (alert.direction === "above" ? price >= alert.price : price <= alert.price);
}

export function readPriceAlerts(storage: Pick<Storage, "getItem">, symbol: string): StoredPriceAlert[] {
  try {
    const data: unknown = JSON.parse(storage.getItem(`${alertsStoragePrefix}.${symbol}`) ?? "[]");
    return Array.isArray(data) ? data.filter(isStoredPriceAlert) : [];
  } catch { return []; }
}

export function listPriceAlerts(storage: Pick<Storage, "length" | "key" | "getItem">): ManagedPriceAlert[] {
  const result: ManagedPriceAlert[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(`${alertsStoragePrefix}.`)) continue;
    const symbol = key.slice(alertsStoragePrefix.length + 1);
    for (const alert of readPriceAlerts(storage, symbol)) result.push({ ...alert, symbol });
  }
  return result.sort((a, b) => a.symbol.localeCompare(b.symbol) || b.price - a.price);
}

export function savePriceAlerts(symbol: string, alerts: StoredPriceAlert[]) {
  localStorage.setItem(`${alertsStoragePrefix}.${symbol}`, JSON.stringify(alerts));
  let drawings: unknown = [];
  try { drawings = JSON.parse(localStorage.getItem(`screener.chart.drawings.v1.${symbol}`) ?? "[]"); } catch {}
  window.dispatchEvent(new CustomEvent(objectsSyncEvent, {
    detail: { source: "alert-manager", symbol, alerts, drawings: Array.isArray(drawings) ? drawings : [] }
  }));
}
