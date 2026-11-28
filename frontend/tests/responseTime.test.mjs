import assert from "node:assert/strict";
import test from "node:test";
import { createExpression } from "@maplibre/maplibre-gl-style-spec";
import {
  RESPONSE_TIME_BANDS,
  RESPONSE_TIME_NO_DATA_COLOR,
  formatResponseTime,
  isResponseTimeLayer,
  responseTimeBand,
  responseTimeBands,
  responseTimeCategory,
  responseTimeColorExpression,
  responseTimePaletteName,
  summarizeResponseTimes,
} from "../src/responseTime.ts";

const boundaryCases = [
  [0, 0], [32, 0], [239.999, 0], [240, 1], [299.999, 1],
  [300, 2], [359.999, 2], [360, 3], [479.999, 3], [480, 4], [876, 4],
];
const invalidValues = [null, undefined, "", "0", "300", false, true, NaN, Infinity, -Infinity, -0.001, {}, []];

test("response-time bands use common minute boundaries and include zero", () => {
  for (const [seconds, expected] of boundaryCases) {
    assert.equal(responseTimeBand(seconds), expected, `response time ${seconds}`);
  }
});

test("invalid response times cannot be displayed as the shortest duration", () => {
  for (const value of invalidValues) {
    assert.equal(responseTimeBand(value), null);
    assert.equal(formatResponseTime(value), "Unavailable");
  }
});

test("response-time formatting rounds seconds before carrying into minutes", () => {
  assert.equal(formatResponseTime(324), "5 min 24 s");
  assert.equal(formatResponseTime(324.49), "5 min 24 s");
  assert.equal(formatResponseTime(324.5), "5 min 25 s");
  assert.equal(formatResponseTime(359.499), "5 min 59 s");
  assert.equal(formatResponseTime(359.5), "6 min 0 s");
  assert.equal(formatResponseTime(59.9), "1 min 0 s");
  assert.equal(formatResponseTime(0), "0 min 0 s");
  assert.equal(formatResponseTime(-0), "0 min 0 s");
});

test("response-time summaries count each grid once, including unavailable comparisons", () => {
  const values = [...boundaryCases.map(([seconds]) => seconds), null, undefined, -1, "300"];
  const summary = summarizeResponseTimes(values.map(value => ({ properties: { Average_Response_Time_sec_GridBased: value } })));
  assert.deepEqual(summary, { total: 15, counts: [3, 2, 2, 2, 2], missing: 4 });
  assert.equal(summary.counts.reduce((sum, count) => sum + count, 0) + summary.missing, summary.total);
  assert.deepEqual(summarizeResponseTimes([]), { total: 0, counts: [0, 0, 0, 0, 0], missing: 0 });
});

test("MapLibre uses distinct palettes with identical minute boundaries and missing-data behavior", () => {
  const expectedPalettes = {
    existing_mvc_response_time: ["#c6dbef", "#9ecae1", "#6baed6", "#3182bd", "#08519c"],
    existing_non_mvc_response_time: ["#e2d9ef", "#c3afd8", "#a184be", "#8056a3", "#542788"],
  };
  for (const [layerId, colors] of Object.entries(expectedPalettes)) {
    const bands = responseTimeBands(layerId);
    assert.deepEqual(bands.map(band => band.label), RESPONSE_TIME_BANDS.map(band => band.label));
    assert.deepEqual(bands.map(band => band.color), colors);
    const parsed = createExpression(responseTimeColorExpression(layerId));
    assert.equal(parsed.result, "success", parsed.result === "error" ? JSON.stringify(parsed.value) : undefined);
    const evaluate = properties => parsed.value.evaluate({}, { type: 3, properties });
    for (const [seconds, expected] of boundaryCases) {
      assert.equal(evaluate({ Average_Response_Time_sec_GridBased: seconds }), colors[expected], `${layerId}: ${seconds} seconds`);
    }
    for (const value of invalidValues) {
      assert.equal(evaluate({ Average_Response_Time_sec_GridBased: value }), RESPONSE_TIME_NO_DATA_COLOR);
    }
    assert.equal(evaluate({}), RESPONSE_TIME_NO_DATA_COLOR);
    assert.ok(colors.every(color => color !== RESPONSE_TIME_NO_DATA_COLOR));
  }
  assert.equal(responseTimePaletteName("existing_mvc_response_time"), "blue");
  assert.equal(responseTimePaletteName("existing_non_mvc_response_time"), "purple");
});

test("response-time helpers identify both categories without matching other layers", () => {
  assert.equal(isResponseTimeLayer("existing_mvc_response_time"), true);
  assert.equal(isResponseTimeLayer("existing_non_mvc_response_time"), true);
  assert.equal(responseTimeCategory("existing_mvc_response_time"), "MVC");
  assert.equal(responseTimeCategory("existing_non_mvc_response_time"), "Non-MVC");
  assert.equal(isResponseTimeLayer("existing_mvc_incidents"), false);
  assert.equal(isResponseTimeLayer("allocation_historical_s1_mvc_freeflow_change"), false);
});
