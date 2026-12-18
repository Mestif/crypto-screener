import { create } from "zustand";
import type { MarketSnapshot } from "@/lib/markets";

type ConnectionState = "idle" | "connecting" | "connected" | "disconnected" | "error";

type MarketState = {
  connectionState: ConnectionState;
  snapshots: MarketSnapshot[];
  lastError: string | null;
  demoMode: boolean;
  setConnectionState: (state: ConnectionState) => void;
  setSnapshots: (snapshots: MarketSnapshot[]) => void;
  updateSymbolPrice: (symbol: string, price: number) => void;
  updateSnapshots: (updater: (snapshots: MarketSnapshot[]) => MarketSnapshot[]) => void;
  setError: (error: string | null) => void;
  setDemoMode: (enabled: boolean) => void;
};

export const useMarketStore = create<MarketState>((set) => ({
  connectionState: "idle",
  snapshots: [],
  lastError: null,
  demoMode: false,
  setConnectionState: (connectionState) => set({ connectionState }),
  setSnapshots: (snapshots) => set({ snapshots }),
  updateSymbolPrice: (symbol, price) =>
    set((state) => ({
      snapshots: state.snapshots.map((snapshot) =>
        snapshot.symbol === symbol
          ? {
              ...snapshot,
              price,
              updatedAt: new Date().toISOString()
            }
          : snapshot
      )
    })),
  updateSnapshots: (updater) => set((state) => ({ snapshots: updater(state.snapshots) })),
  setError: (lastError) => set({ lastError }),
  setDemoMode: (demoMode) => set({ demoMode })
}));
