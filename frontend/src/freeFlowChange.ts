export const FREE_FLOW_CHANGE_TOLERANCE = 0.05;
export const NO_DATA_COLOR = "#64748b";

export const FREE_FLOW_CHANGE_BANDS = [
  { label: ">60 s faster", color: "#006d2c" },
  { label: ">10–60 s faster", color: "#31a354" },
  { label: ">0.05–10 s faster", color: "#a1d99b" },
  { label: "Unchanged (±0.05 s)", color: "#e2e8f0" },
  { label: ">0.05–10 s slower", color: "#fca5a5" },
  { label: ">10–60 s slower", color: "#f97316" },
  { label: ">60 s slower", color: "#b91c1c" },
] as const;

export function isFreeFlowChangeLayer(id: string): boolean {
  return id.endsWith("_mvc_freeflow_change");
}

export function freeFlowChangeBand(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < -60) return 0;
  if (value < -10) return 1;
  if (value < -FREE_FLOW_CHANGE_TOLERANCE) return 2;
  if (value <= FREE_FLOW_CHANGE_TOLERANCE) return 3;
  if (value <= 10) return 4;
  if (value <= 60) return 5;
  return 6;
}

export function freeFlowChangeColorExpression(): unknown[] {
  const value = ["get", "FreeFlow_Change_sec"];
  return [
    "case",
    ["==", ["typeof", value], "number"],
    [
      "case",
      // The range guard also excludes nonfinite numbers in programmatic sources.
      ["all", [">=", value, -Number.MAX_VALUE], ["<=", value, Number.MAX_VALUE]],
      [
        "case",
        ["<", value, -60], FREE_FLOW_CHANGE_BANDS[0].color,
        ["<", value, -10], FREE_FLOW_CHANGE_BANDS[1].color,
        ["<", value, -FREE_FLOW_CHANGE_TOLERANCE], FREE_FLOW_CHANGE_BANDS[2].color,
        ["<=", value, FREE_FLOW_CHANGE_TOLERANCE], FREE_FLOW_CHANGE_BANDS[3].color,
        ["<=", value, 10], FREE_FLOW_CHANGE_BANDS[4].color,
        ["<=", value, 60], FREE_FLOW_CHANGE_BANDS[5].color,
        FREE_FLOW_CHANGE_BANDS[6].color,
      ],
      NO_DATA_COLOR,
    ],
    NO_DATA_COLOR,
  ];
}

export function summarizeFreeFlowChanges(features: Array<{ properties: Record<string, unknown> }>): {
  total: number;
  counts: number[];
  faster: number;
  unchanged: number;
  slower: number;
  missing: number;
} {
  const counts = FREE_FLOW_CHANGE_BANDS.map(() => 0);
  let missing = 0;
  for (const feature of features) {
    const band = freeFlowChangeBand(feature.properties.FreeFlow_Change_sec);
    if (band === null) missing += 1;
    else counts[band] += 1;
  }
  return {
    total: features.length,
    counts,
    faster: counts[0] + counts[1] + counts[2],
    unchanged: counts[3],
    slower: counts[4] + counts[5] + counts[6],
    missing,
  };
}

export function freeFlowChangeHeadline(value: unknown): string {
  const band = freeFlowChangeBand(value);
  if (band === null) return "Comparison unavailable";
  if (band === 3) return "Unchanged within ±0.05 s";
  return `${Math.abs(value as number).toFixed(2)} s ${band < 3 ? "faster" : "slower"}`;
}
