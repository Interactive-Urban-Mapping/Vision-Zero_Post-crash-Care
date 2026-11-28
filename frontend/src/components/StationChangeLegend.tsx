import { useEffect, useState } from "react";
import { StationChangeSymbol } from "../stationChangeSymbols";
import type { LayerDefinition } from "../types";

const outcomes = [
  { status: "Improved", label: "Faster average travel" },
  { status: "Worsened", label: "Slower average travel" },
  { status: "Unchanged", label: "Unchanged" },
  { status: "No MVC demand for comparison", label: "No MVC comparison" },
];

// Match the existing map's four marker sizes; the ranges are a rounded guide.
const sizeGuide = [
  { label: "≤10 s", size: 32 * 0.7 },
  { label: ">10–30 s", size: 32 * 0.9 },
  { label: ">30–60 s", size: 32 * 1.1 },
  { label: ">60 s", size: 32 * 1.3 },
];

export function StationChangeLegend({ layer }: { layer: LayerDefinition }) {
  const [result, setResult] = useState<{ url: string; counts: number[] | null; total: number; error: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(layer.url, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error("Station request failed"); return response.json(); })
      .then(data => {
        if (!Array.isArray(data.features)) throw new Error("Station data unavailable");
        const counts = outcomes.map(() => 0);
        for (const feature of data.features) {
          // Use the same source status as the map marker, not grid-change thresholds.
          const index = outcomes.findIndex(outcome => outcome.status === feature.properties?.Status);
          counts[index < 0 ? 3 : index] += 1;
        }
        if (!controller.signal.aborted) setResult({ url: layer.url, counts, total: data.features.length, error: false });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ url: layer.url, counts: null, total: 0, error: true }); });
    return () => controller.abort();
  }, [layer.url]);

  const current = result?.url === layer.url ? result : null;
  const model = layer.workspace === "historical" ? "Historical" : layer.id.startsWith("allocation_ml_rf_") ? "RF" : "XGB";
  const scenario = layer.workspace === "historical" ? `Historical · ${layer.scenario ?? "Selected scenario"}` : layer.scenario ?? model;

  return <section className="legend-layer station-change-legend" aria-label={`${scenario} station travel-time legend`}>
    <h3>MVC travel-time change by station</h3>
    <p className="change-scenario">{scenario}</p>
    <p className="change-caption">Modeled free-flow travel · weighted averages</p>
    <table className="change-band-table station-outcome-table">
      <thead><tr><th scope="col">Direction of change</th><th scope="col">Stations</th></tr></thead>
      <tbody>{outcomes.map((outcome, index) => <tr key={outcome.status}>
        <th scope="row"><span className="station-outcome-label"><StationChangeSymbol status={outcome.status} size={22} /><span>{outcome.label}</span></span></th>
        <td>{current?.counts ? current.counts[index].toLocaleString() : "—"}</td>
      </tr>)}</tbody>
    </table>
    <div className="station-size-key" aria-label="Arrow sizes: larger arrows mean larger changes in seconds">
      <p>Larger arrow = greater time change</p>
      <div className="station-size-examples">{sizeGuide.map(band => <div key={band.label}>
        <span className="station-size-example"><StationChangeSymbol status="Improved" size={band.size} /></span>
        <span>{band.label}</span>
      </div>)}</div>
      <p className="station-size-note">Same size scale for both directions.</p>
    </div>
    {(!current?.counts || current.error) && <p className="change-caption" role="status">{current?.error ? "Station counts unavailable. Symbol key still applies." : "Loading station counts…"}</p>}
    <details className="change-explanation">
      <summary>What this comparison means</summary>
      <p>{current?.counts ? `${current.total} stations. ` : ""}Counts describe stations, not incidents or the share of demand. Each marker compares a revised station average with its existing-service baseline; assigned demand and territory can change.</p>
      <p>{layer.workspace === "historical" ? "Historical averages use incident count × operational complexity (severity) as weights." : "RF and XGB averages use predicted demand as weights."} Free-flow travel excludes traffic delays, dispatch and crew turnout.</p>
      <p>Station improvement = existing − revised average, in seconds. A positive improvement means faster travel.</p>
      <p>The cross means an MVC average is unavailable for comparison; it does not mean zero travel time. Size ranges are a rounded guide to the absolute difference in seconds. Click a station symbol for the underlying values.</p>
    </details>
  </section>;
}
