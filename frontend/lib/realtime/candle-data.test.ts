import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeHistory, patchKind, previewCandle } from "./candle-data.ts";
const bar = (time: number, close = 10) => ({ time, open: 10, high: 12, low: 8, close, volume: 25 });
test("recovery distinguishes corrections from missing bars", () => {
  assert.equal(patchKind([bar(60), bar(180)], [bar(120)]), "replace");
  assert.equal(patchKind([bar(60), bar(120)], [bar(60, 11)]), "update");
  assert.deepEqual(mergeHistory([bar(60), bar(180)], [bar(120), bar(180, 9)]).map(x => [x.time, x.close]), [[60,10],[120,10],[180,9]]);
});
test("preview preserves authoritative open and volume and cannot change a different bucket", () => {
  assert.deepEqual(previewCandle(bar(60), 15, 70_000, 60_000), { ...bar(60), high: 15, close: 15 });
  assert.equal(previewCandle(bar(60), 15, 120_000, 60_000), null);
  assert.equal(previewCandle(bar(60), NaN, 70_000, 60_000), null);
});
