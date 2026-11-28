import type { StationPopupContext } from "./comparison";
import { attributeLabel, displayAttribute } from "./formatting";
import { allocationLayerPrefix, manualAllocationSourceIds } from "./mapConfig";

export function stationComparisonPopup(station: string, context: StationPopupContext) {
  const format = (value: number | undefined) => value == null ? "—" : value.toFixed(2);
  const rows = (["MVC", "Non-MVC"] as const).map(category => {
    const before = context.before.stations[station]?.[category];
    const after = context.after.stations[station]?.[category];
    const change = before != null && after != null ? after - before : undefined;
    const percent = change != null && before ? 100 * change / before : undefined;
    return `<tr><th>${category}</th><td>${format(before)}</td><td>${format(after)}</td><td>${format(change)}</td><td>${format(percent)}</td></tr>`;
  }).join("");
  return `<section class="station-comparison-popup"><h3>Station ${escapeHtml(station)}</h3><p>${escapeHtml(context.scenario)}</p><p><strong>Existing service area:</strong> ${format(context.existingAreas[station])} km²</p><table><caption>Average free-flow travel time</caption><thead><tr><th>Demand</th><th>Existing (s)</th><th>Optimized (s)</th><th>Change (s)</th><th>Change (%)</th></tr></thead><tbody>${rows}</tbody></table><p>Negative change means faster travel. Excludes dispatch and turnout time.</p></section>`;
}
function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
function popupRows(properties: Record<string, unknown>, fields: Array<[string, string]>) {
  return fields
    .filter(([, key]) => properties[key] !== null && properties[key] !== undefined && properties[key] !== "")
    .map(([label, key]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(displayAttribute(properties[key]))}</td></tr>`)
    .join("");
}
export function popupHtml(layerId: string, properties: Record<string, unknown>) {
  let rows = "";
  if (layerId === "fire_stations") {
    rows = popupRows(properties, [
      ["Station", "STATION10"],
      ["Address", "ADDRESS5"],
      ["Year built", "YEAR_BU11"],
    ]);
  } else if (layerId === "service_area") {
    rows = popupRows(properties, [["Run area", "RUN_AREA"]]);
  } else if (layerId === "centrelines") {
    rows = popupRows(properties, [
      ["Street", "LINEAR_30"],
      ["Feature", "FEATURE36"],
    ]);
  } else if (layerId.startsWith(allocationLayerPrefix)) {
    rows = popupRows(properties, [
      ["Station", "Station_ID"],
      ["Baseline MVC travel time", "Baseline_MVC_Avg_sec"],
      ["Scenario", "Scenario"],
      ["Model variant", "Variant"],
      ["Scenario MVC travel time", "Scenario_MVC_Avg_sec"],
      ["Improvement (seconds)", "Improvement_sec"],
      ["Improvement (%)", "Improvement_pct"],
      ["Status", "Status"],
      ["Grids", "Grid_Count"],
      ["Grid", "Grid_ID"],
      ["Allocated station", "Allocated_Station"],
      ["Demand type", "Demand_Type"],
      ["Incidents", "Unique_Incidents"],
      ["Allocated demand", "Allocated_Demand"],
      ["Density basis", "Density_Basis"],
      ["Average free-flow time", "Average_FreeFlow_Time_sec"],
      ["Free-flow time", "FreeFlow_Time_sec"],
      ["Existing baseline travel time (sec)", "Baseline_FreeFlow_Time_sec"],
      ["Revised optimized travel time (sec)", "Optimized_FreeFlow_Time_sec"],
      ["Grid travel-time change (revised − existing)", "FreeFlow_Change_sec"],
      ["Workload", "Allocated_Service_Workload_sec"],
      ["Average service time", "Average_Service_Time_sec"],
      ["Weighted average MVC paths", "Average_Effective_Path_Count_Under240"],
      ["Path weighting", "Average_Paths_Weighting"],
    ]);
  } else if (layerId === "existing_mvc_incidents" || layerId === "existing_non_mvc_incidents") {
    rows = popupRows(properties, [
      ["Incident", "INCIDENT_N"],
      ["Type", "Final_Inci"],
      ["Station area", "Incident_S"],
      ["Ward", "Incident_W"],
      ["Response time", "Response_T"],
      ["Service time", "Service_Ti"],
    ]);
  } else if (layerId === "existing_mvc_response_time" || layerId === "existing_non_mvc_response_time") {
    rows = popupRows(properties, [
      ["Grid", "GRID_ID"],
      ["Category", "Category"],
      ["Incidents", "Grid_Total_Incidents"],
      ["Average response time", "Average_Response_Time_sec_GridBased"],
      ["Median response time", "Median_Response_Time_sec_GridBased"],
      ["Historical stations", "Number_of_Historical_Stations"],
    ]);
  } else if ((Object.values(manualAllocationSourceIds) as string[]).includes(layerId)) {
    rows = popupRows(properties, [
      ["Grids", "Grid_Count"],
      ["Grid", "GRID_ID"],
      ["Allocated station", "Allocated_Station"],
      ["Demand type", "Demand_Type"],
      ["Incidents", "Unique_Incidents"],
      ["Allocated demand", "Allocated_Demand"],
      ["Density basis", "Density_Basis"],
      ["Average free-flow time", "Average_FreeFlow_Time_sec"],
      ["Free-flow time", "FreeFlow_Time_sec"],
      ["MVC paths", "Effective_Path_Count_Under240"],
      ["Average MVC paths", "Average_Effective_Path_Count_Under240"],
    ]);
  }
  if (!rows) {
    rows = Object.entries(properties)
      .filter(([, value]) => value !== null && value !== "")
      .slice(0, 12)
      .map(([key, value]) => `<tr><th>${escapeHtml(attributeLabel(key))}</th><td>${escapeHtml(displayAttribute(value))}</td></tr>`)
      .join("");
  }
  return `<table class="popup-table">${rows || "<tr><td>No attributes</td></tr>"}</table>`;
}
