"use client";
import { Download, Upload } from "lucide-react";
import { useRef, useState } from "react";

const allowed = (key: string) => ["screener.workspace.layout.v1", "screener.workspace.favorites.v1", "screener.watchlist.columns.v1", "screener.alert.history.v1"].includes(key) || /^screener\.chart\.(drawings|alerts)\.v1\.[A-Z0-9]+$/.test(key);
function snapshot() {
  const data: Record<string, unknown> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    if (!allowed(key)) continue;
    try { data[key] = JSON.parse(localStorage.getItem(key)!); } catch {}
  }
  if (data["screener.workspace.layout.v1"] && typeof data["screener.workspace.layout.v1"] === "object") {
    const layout = { ...data["screener.workspace.layout.v1"] as Record<string, unknown> };
    delete layout.telegramSettings;
    data["screener.workspace.layout.v1"] = layout;
  }
  return data;
}

export function WorkspaceBackup() {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  const exportBackup = () => {
    const content = JSON.stringify({ format: "cryptowatcher-workspace", version: 1, savedAt: Date.now(), data: snapshot() }, null, 2);
    const native = (window as Window & { webkit?: { messageHandlers?: { nativeNotify?: { postMessage: (value: unknown) => void } } } }).webkit?.messageHandlers?.nativeNotify;
    if (native) { native.postMessage({ type: "workspace-backup", content }); return; }
    const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = `CryptoWatcher-${new Date().toISOString().slice(0, 10)}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="w-full border-t border-line pt-2 text-[11px] text-slate-400">
    <div className="flex items-center justify-between"><span>Рабочее пространство</span><div className="flex gap-1">
      <button type="button" aria-label="Экспорт рисунков и настроек" title="Экспорт рисунков и настроек" className="rounded p-1.5 hover:bg-surface" onClick={exportBackup}><Download size={15} /></button>
      <button type="button" aria-label="Импорт рисунков и настроек" title="Импорт рисунков и настроек" className="rounded p-1.5 hover:bg-surface" onClick={() => input.current?.click()}><Upload size={15} /></button>
    </div></div>
    <input ref={input} hidden type="file" accept="application/json,.json" onChange={async event => {
      const file = event.target.files?.[0]; if (!file) return;
      try {
        if (file.size > 2_000_000) throw Error("Файл больше 2 МБ");
        const backup = JSON.parse(await file.text());
        if (backup.format !== "cryptowatcher-workspace" || backup.version !== 1 || !backup.data || typeof backup.data !== "object" || Array.isArray(backup.data)) throw Error("Неверный формат резервной копии");
        const entries = Object.entries(backup.data).filter(([key]) => allowed(key));
        for (const [key, value] of entries) {
          if (key.includes(".chart.") && (!Array.isArray(value) || value.some(item => !item || typeof item.id !== "string" || (key.includes(".drawings.") ? ![item.start, item.end].every(anchor => anchor && Number.isFinite(anchor.time) && anchor.time > 0 && Number.isFinite(anchor.price) && anchor.price > 0) : !Number.isFinite(item.price) || item.price <= 0)))) throw Error("Некорректные координаты объектов");
        }
        const previous = new Map(entries.map(([key]) => [key, localStorage.getItem(key)]));
        localStorage.setItem("cryptowatcher.backup.previous", JSON.stringify(snapshot()));
        try {
          for (const [key, value] of entries) {
            if (key === "screener.workspace.layout.v1") {
              const current = JSON.parse(localStorage.getItem(key) ?? "{}");
              localStorage.setItem(key, JSON.stringify({ ...current, ...value as object, telegramSettings: current.telegramSettings }));
            } else localStorage.setItem(key, JSON.stringify(value));
          }
        } catch (error) {
          previous.forEach((value, key) => value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value));
          throw error;
        }
        window.location.reload();
      } catch (error) { setStatus(error instanceof Error ? error.message : "Импорт не выполнен"); }
      finally { event.target.value = ""; }
    }} />
    {status && <p role="status" className="mt-1">{status}</p>}
  </div>;
}
