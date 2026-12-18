"use client";
import { useSyncExternalStore } from "react";
import type { ChartSyncCrosshair } from "@/components/market-chart";
let value: ChartSyncCrosshair | null = null;
let pending: ChartSyncCrosshair | null = null;
let frame = 0;
const listeners = new Set<() => void>();
export function publishCrosshair(next: ChartSyncCrosshair | null) {
  pending = next;
  if (frame) return;
  frame = requestAnimationFrame(() => { frame = 0; value = pending; listeners.forEach(listener => listener()); });
}
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); if (!listeners.size) { cancelAnimationFrame(frame); frame = 0; value = pending = null; } }; }
export function useSyncedCrosshair() { return useSyncExternalStore(subscribe, () => value, () => null); }
