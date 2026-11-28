import assert from "node:assert/strict";
import test from "node:test";
import { createExpression } from "@maplibre/maplibre-gl-style-spec";
import {
  FREE_FLOW_CHANGE_BANDS,
  NO_DATA_COLOR,
  freeFlowChangeBand,
  freeFlowChangeColorExpression,
  freeFlowChangeHeadline,
  isFreeFlowChangeLayer,
  summarizeFreeFlowChanges,
} from "../src/freeFlowChange.ts";

const boundaryCases = [
  [-867.187096, 0], [-60.001, 0], [-60, 1], [-10.001, 1], [-10, 2],
  [-0.050001, 2], [-0.05, 3], [-0.000109, 3], [-0, 3], [0, 3],
  [0.000431, 3], [0.05, 3], [0.050001, 4], [10, 4], [10.001, 5],
  [60, 5], [60.001, 6], [296.473351, 6],
];

test("fixed bands have symmetric boundaries, with 10 and 60 included in the smaller band", () => {
  for (const [value, expected] of boundaryCases) {
    assert.equal(freeFlowChangeBand(value), expected, `change ${value}`);
    assert.equal(freeFlowChangeBand(-value), 6 - expected, `opposite change ${-value}`);
  }
});

test("missing, coerced, and nonfinite data cannot appear unchanged", () => {
  for (const value of [null, undefined, "", "0", "-20", false, true, NaN, Infinity, -Infinity, {}, []]) {
    assert.equal(freeFlowChangeBand(value), null);
    assert.equal(freeFlowChangeHeadline(value), "Comparison unavailable");
  }
});

test("headlines explain direction and suppress insignificant rounding residuals", () => {
  assert.equal(freeFlowChangeHeadline(-23.416), "23.42 s faster");
  assert.equal(freeFlowChangeHeadline(23.416), "23.42 s slower");
  for (const value of [-0.05, -0.000109, 0, 0.000431, 0.05]) {
    assert.equal(freeFlowChangeHeadline(value), "Unchanged within ±0.05 s");
  }
});

test("summary conserves grids and derives status from the numeric change, not stored direction", () => {
  const features = [...boundaryCases.map(([value]) => value), null, undefined, "0"].map(value => ({
    properties: { FreeFlow_Change_sec: value, Change_Direction: "Saved" },
  }));
  const summary = summarizeFreeFlowChanges(features);
  assert.deepEqual(summary.counts, [2, 2, 2, 6, 2, 2, 2]);
  assert.equal(summary.faster, 6);
  assert.equal(summary.unchanged, 6);
  assert.equal(summary.slower, 6);
  assert.equal(summary.missing, 3);
  assert.equal(summary.total, 21);
  assert.equal(summary.counts.reduce((sum, count) => sum + count, 0) + summary.missing, summary.total);
  assert.equal(summary.faster + summary.unchanged + summary.slower + summary.missing, summary.total);
  assert.deepEqual(summarizeFreeFlowChanges([]), {
    total: 0, counts: [0, 0, 0, 0, 0, 0, 0], faster: 0, unchanged: 0, slower: 0, missing: 0,
  });
});

test("map colors agree with all band boundaries and distinguish absent values", () => {
  const parsed = createExpression(freeFlowChangeColorExpression());
  assert.equal(parsed.result, "success", parsed.result === "error" ? JSON.stringify(parsed.value) : undefined);
  const evaluate = properties => parsed.value.evaluate({}, { type: 3, properties });
  for (const [value, expected] of boundaryCases) {
    assert.equal(evaluate({ FreeFlow_Change_sec: value }), FREE_FLOW_CHANGE_BANDS[expected].color);
  }
  for (const value of [null, undefined, "0", false, NaN, Infinity, -Infinity]) {
    assert.equal(evaluate({ FreeFlow_Change_sec: value }), NO_DATA_COLOR);
  }
  assert.equal(evaluate({}), NO_DATA_COLOR);
  assert.notEqual(NO_DATA_COLOR, FREE_FLOW_CHANGE_BANDS[3].color);
});

test("only MVC change-grid layer IDs match", () => {
  assert.equal(isFreeFlowChangeLayer("allocation_historical_s1_mvc_freeflow_change"), true);
  assert.equal(isFreeFlowChangeLayer("allocation_ml_rf_s1_mvc_freeflow_change"), true);
  assert.equal(isFreeFlowChangeLayer("allocation_historical_s1_station_changes"), false);
  assert.equal(isFreeFlowChangeLayer("allocation_historical_s1_mvc"), false);
});
