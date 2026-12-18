import { test } from "node:test";
import assert from "node:assert/strict";
import { listPriceAlerts, readPriceAlerts, shouldTriggerPriceAlert } from "./price-alerts.ts";

test("legacy alerts stay enabled and paused alerts never trigger in either direction", () => {
  const alert = { id: "a", price: 100, direction: "above" as const, triggered: false };
  assert.equal(shouldTriggerPriceAlert(alert, 100), true);
  assert.equal(shouldTriggerPriceAlert(alert, 99), false);
  assert.equal(shouldTriggerPriceAlert({ ...alert, enabled: false }, 101), false);
  assert.equal(shouldTriggerPriceAlert({ ...alert, direction: "below", enabled: false }, 99), false);
  assert.equal(shouldTriggerPriceAlert({ ...alert, triggered: true }, 101), false);
  assert.equal(shouldTriggerPriceAlert(alert, NaN), false);
});

test("manager reads every symbol without including drawings or corrupt records", () => {
  const entries = new Map([
    ["screener.chart.alerts.v1.ETHUSDT", JSON.stringify([{ id: "eth", price: 3000, direction: "below", triggered: false, enabled: false, label: "Support" }])],
    ["screener.chart.alerts.v1.BTCUSDT", JSON.stringify([{ id: "btc", price: 65000, direction: "above", triggered: false }, { id: "bad", price: -1, direction: "above", triggered: false }])],
    ["screener.chart.alerts.v1.SOLUSDT", "broken json"],
    ["screener.chart.drawings.v1.BTCUSDT", "[]"]
  ]);
  const storage = { length: entries.size, key: (i: number) => [...entries.keys()][i], getItem: (key: string) => entries.get(key) ?? null };
  assert.equal(listPriceAlerts(storage).length, 2);
  assert.equal(listPriceAlerts(storage)[1].label, "Support");
  assert.equal(readPriceAlerts(storage, "SOLUSDT").length, 0);
});
