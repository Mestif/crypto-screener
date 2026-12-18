export type Candle = { time: number; open: number; high: number; low: number; close: number; volume?: number };

export function mergeHistory<T extends Candle>(current: T[], incoming: T[]): T[] {
  const entries = new Map(current.map((bar) => [Number(bar.time), bar]));
  for (const bar of incoming) entries.set(Number(bar.time), bar);
  return [...entries.values()].sort((a, b) => a.time - b.time);
}

// Existing historical corrections and missing bars require different chart APIs.
export function patchKind<T extends Candle>(current: T[], incoming: T[]): "replace" | "update" {
  const last = current.at(-1)?.time;
  if (last === undefined) return "replace";
  const times = new Set(current.map((bar) => Number(bar.time)));
  return incoming.some((bar) => bar.time < last && !times.has(Number(bar.time))) ? "replace" : "update";
}

export function previewCandle<T extends Candle>(bar: T, price: number, tradeTimeMs: number, intervalMs: number): T | null {
  if (!Number.isFinite(price) || price <= 0 || Math.floor(tradeTimeMs / intervalMs) * intervalMs !== Number(bar.time) * 1000) return null;
  return { ...bar, high: Math.max(bar.high, price), low: Math.min(bar.low, price), close: price };
}
