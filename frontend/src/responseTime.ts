export const RESPONSE_TIME_BANDS = [
  { label: "Under 4 min", color: "#c6dbef" },
  { label: "4–<5 min", color: "#9ecae1" },
  { label: "5–<6 min", color: "#6baed6" },
  { label: "6–<8 min", color: "#3182bd" },
  { label: "8 min or more", color: "#08519c" },
] as const;

const NON_MVC_RESPONSE_TIME_COLORS = ["#e2d9ef", "#c3afd8", "#a184be", "#8056a3", "#542788"] as const;
const NON_MVC_RESPONSE_TIME_BANDS = RESPONSE_TIME_BANDS.map((band, index) => ({
  label: band.label,
  color: NON_MVC_RESPONSE_TIME_COLORS[index],
}));

export const RESPONSE_TIME_NO_DATA_COLOR = "#64748b";
const RESPONSE_TIME_BREAKS = [240, 300, 360, 480] as const;

export function isResponseTimeLayer(id: string): boolean {
  return id === "existing_mvc_response_time" || id === "existing_non_mvc_response_time";
}

export function responseTimeCategory(id: string): "MVC" | "Non-MVC" {
  return id === "existing_non_mvc_response_time" ? "Non-MVC" : "MVC";
}

export function responseTimeBands(layerId: string): ReadonlyArray<{ label: string; color: string }> {
  return layerId === "existing_non_mvc_response_time" ? NON_MVC_RESPONSE_TIME_BANDS : RESPONSE_TIME_BANDS;
}

export function responseTimePaletteName(layerId: string): "blue" | "purple" {
  return layerId === "existing_non_mvc_response_time" ? "purple" : "blue";
}

export function responseTimeBand(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  const index = RESPONSE_TIME_BREAKS.findIndex(upper => value < upper);
  return index < 0 ? RESPONSE_TIME_BANDS.length - 1 : index;
}

export function responseTimeColorExpression(layerId: string): unknown[] {
  const value = ["get", "Average_Response_Time_sec_GridBased"];
  const bands = responseTimeBands(layerId);
  return [
    "case",
    ["==", ["typeof", value], "number"],
    [
      "case",
      ["all", [">=", value, 0], ["<=", value, Number.MAX_VALUE]],
      [
        "case",
        ...RESPONSE_TIME_BREAKS.flatMap((upper, index) => [["<", value, upper], bands[index].color]),
        bands[bands.length - 1].color,
      ],
      RESPONSE_TIME_NO_DATA_COLOR,
    ],
    RESPONSE_TIME_NO_DATA_COLOR,
  ];
}

export function formatResponseTime(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "Unavailable";
  const seconds = Math.round(value);
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

export function summarizeResponseTimes(features: Array<{ properties: Record<string, unknown> }>): {
  total: number;
  counts: number[];
  missing: number;
} {
  const counts = RESPONSE_TIME_BANDS.map(() => 0);
  let missing = 0;
  for (const feature of features) {
    const band = responseTimeBand(feature.properties.Average_Response_Time_sec_GridBased);
    if (band === null) missing += 1;
    else counts[band] += 1;
  }
  return { total: features.length, counts, missing };
}
