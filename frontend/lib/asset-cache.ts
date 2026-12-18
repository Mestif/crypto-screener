import type { AssetInfo } from "./server/asset-info";
const prefix = "cryptowatcher.asset.v2.";

export function readAssetCache(storage: Pick<Storage, "getItem">, symbol: string): AssetInfo | null {
  try {
    const value = JSON.parse(storage.getItem(`${prefix}${symbol}`) ?? "null") as AssetInfo | null;
    return value?.schemaVersion === 2 && value.symbol === symbol && typeof value.title === "string" && typeof value.extract === "string" &&
      Array.isArray(value.links) && Array.isArray(value.contracts) && Number.isFinite(value.updatedAt) && Date.now() - value.updatedAt < 7 * 86_400_000 ? value : null;
  } catch { return null; }
}

export function saveAssetCache(storage: Storage, value: AssetInfo) {
  try {
    const entries: Array<{ key: string; time: number }> = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const cached = readAssetCache(storage, key.slice(prefix.length));
      if (!cached) { entries.push({ key, time: 0 }); continue; }
      entries.push({ key, time: cached.updatedAt });
    }
    entries.sort((a, b) => a.time - b.time);
    for (const entry of entries.slice(0, Math.max(0, entries.length - 63))) storage.removeItem(entry.key);
    storage.setItem(`${prefix}${value.symbol}`, JSON.stringify(value));
  } catch { /* Storage pressure must not prevent opening a ticker. */ }
}
