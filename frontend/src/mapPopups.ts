import type { StationPopupContext } from "./comparison";
import { attributeLabel, displayAttribute } from "./formatting";
import { allocationLayerPrefix, manualAllocationSourceIds } from "./mapConfig";
import { freeFlowChangeBand, freeFlowChangeHeadline, isFreeFlowChangeLayer } from "./freeFlowChange";
import { formatResponseTime, isResponseTimeLayer, responseTimeCategory, responseTimePaletteName } from "./responseTime";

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
export function popupHtml(layerId: string, properties: Record<string, unknown>, scenario?: string) {
  if (isFreeFlowChangeLayer(layerId)) return freeFlowChangePopup(properties, layerId.includes("_historical_") && scenario ? `Historical · ${scenario}` : scenario);
  if (isResponseTimeLayer(layerId)) return responseTimePopup(layerId, properties);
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
      ["Existing MVC free-flow average (sec)", "Baseline_MVC_Avg_sec"],
      ["Scenario", "Scenario"],
      ["Model variant", "Variant"],
      ["Revised MVC free-flow average (sec)", "Scenario_MVC_Avg_sec"],
      ["Improvement: existing − revised (sec)", "Improvement_sec"],
      ["Improvement (%)", "Improvement_pct"],
      ["Status", "Status"],
      ["Grids", "Grid_Count"],
      ["Grid", "Grid_ID"],
      ["Allocated station", "Allocated_Station"],
      ["Demand type", "Demand_Type"],
      ["Incidents", "Unique_Incidents"],
      ["Allocated demand", "Allocated_Demand"],
      ["Density basis", "Density_Basis"],
      ["Average free-flow travel (sec)", "Average_FreeFlow_Time_sec"],
      ["Free-flow travel (sec)", "FreeFlow_Time_sec"],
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
      ["Recorded response time (sec)", "Response_T"],
      ["Service time (sec)", "Service_Ti"],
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
      ["Average free-flow travel (sec)", "Average_FreeFlow_Time_sec"],
      ["Free-flow travel (sec)", "FreeFlow_Time_sec"],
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

function freeFlowChangePopup(properties: Record<string, unknown>, scenarioLabel?: string) {
  const delta = properties.FreeFlow_Change_sec;
  const band = freeFlowChangeBand(delta);
  const state = band === null ? "missing" : band < 3 ? "faster" : band > 3 ? "slower" : "unchanged";
  const time = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(2)} s` : "Unavailable";
  const scenario = scenarioLabel ? escapeHtml(scenarioLabel) : [properties.Variant, properties.Scenario].filter(Boolean).map(escapeHtml).join(" · ");
  const rows = popupRows(properties, [
    ["Revised station", "Allocated_Station"],
    ["Observed incidents", "Unique_Incidents"],
    ["Predicted demand weight", "Predicted_Demand_Weight_SUM"],
  ]);
  return `<section class="freeflow-change-popup">
    <h3>MVC · Grid ${escapeHtml(properties.Grid_ID ?? properties.GRID_ID ?? "—")}</h3>
    <p class="change-scenario">${scenario}</p>
    <p class="change-headline ${state}">${escapeHtml(freeFlowChangeHeadline(delta))}</p>
    <div class="change-time-pair"><div><span>Existing baseline</span><strong>${time(properties.Baseline_FreeFlow_Time_sec)}</strong></div><div><span>Revised allocation</span><strong>${time(properties.Optimized_FreeFlow_Time_sec)}</strong></div></div>
    <table class="popup-table">${rows}</table>
    <p class="change-popup-note">Change = revised − existing. Negative means faster. Modeled free-flow travel excludes traffic delays, dispatch and crew turnout.</p>
    ${state === "unchanged" ? '<p class="change-popup-note">Differences within ±0.05 s are treated as rounding noise.</p>' : ""}
  </section>`;
}

function responseTimePopup(layerId: string, properties: Record<string, unknown>) {
  const average = properties.Average_Response_Time_sec_GridBased;
  const median = properties.Median_Response_Time_sec_GridBased;
  const count = properties.Grid_Total_Incidents;
  const countLabel = typeof count === "number" && Number.isFinite(count) && count >= 0 ? count.toLocaleString() : "Unavailable";
  const seconds = typeof average === "number" && Number.isFinite(average) && average >= 0 ? `${average.toFixed(2)} seconds` : "No recorded average";
  const rows = popupRows(properties, [["Historical stations", "Number_of_Historical_Stations"]]);
  return `<section class="response-time-popup ${responseTimePaletteName(layerId)}">
    <h3>${responseTimeCategory(layerId)} · Grid ${escapeHtml(properties.GRID_ID ?? "—")}</h3>
    <p class="change-scenario">Average recorded response time</p>
    <p class="response-time-headline">${formatResponseTime(average)}</p>
    <p class="change-caption">${seconds}</p>
    <div class="change-time-pair"><div><span>Median response</span><strong>${formatResponseTime(median)}</strong></div><div><span>Recorded incidents</span><strong>${countLabel}</strong></div></div>
    <table class="popup-table">${rows}</table>
    <p class="change-popup-note">Study response-time records averaged within this grid; extreme values were capped during preprocessing. This is a recorded response measure, not a modeled free-flow travel estimate.</p>
    ${count === 1 ? '<p class="response-time-sample-note">One recorded incident: the average represents that single observation.</p>' : ""}
  </section>`;
}
