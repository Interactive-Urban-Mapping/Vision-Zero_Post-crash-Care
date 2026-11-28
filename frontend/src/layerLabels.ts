import type { LayerDefinition } from "./types";

// Presentation only: keep source labels and IDs intact for map behavior and data access.
export function layerDisplayName(layer: LayerDefinition, compact = false): string {
  const { id } = layer;
  const category = id.includes("non_mvc") ? "Non-MVC" : "MVC";
  const model = id.startsWith("allocation_ml_rf_") ? "RF" : id.startsWith("allocation_ml_xgb_") ? "XGB" : "";

  if (id === "existing_mvc_response_time" || id === "existing_non_mvc_response_time") return `${category} response time`;
  if (id === "existing_mvc_incidents" || id === "existing_non_mvc_incidents") return `${category} incident areas`;
  if (/^ml_(?:non_)?mvc_(rf|xgb)_prediction$/.test(id)) {
    return `${category} predicted intensity · ${id.endsWith("_rf_prediction") ? "RF" : "XGB"}`;
  }

  let name: string | undefined;
  if (id.startsWith("allocation_")) {
    if (id.endsWith("_station_changes")) name = "MVC travel-time change by station";
    else if (id.endsWith("_mvc_freeflow_change")) name = "MVC travel-time change by grid";
    else if (id.endsWith("_mvc")) name = `${category} area allocation`;
  }
  if (name) {
    if (compact) return model ? `${model}: ${name}` : name;
    if (layer.scenario) return `${name} · ${layer.workspace === "historical" ? "Historical · " : ""}${layer.scenario}`;
    return model ? `${model}: ${name}` : name;
  }
  return compact && layer.groupLabel ? layer.groupLabel : layer.label;
}
