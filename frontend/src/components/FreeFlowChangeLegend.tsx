import { useEffect, useState } from "react";
import { FREE_FLOW_CHANGE_BANDS, NO_DATA_COLOR, summarizeFreeFlowChanges } from "../freeFlowChange";
import type { LayerDefinition } from "../types";

type Summary = ReturnType<typeof summarizeFreeFlowChanges>;

export function FreeFlowChangeLegend({ layer }: { layer: LayerDefinition }) {
  const [result, setResult] = useState<{ url: string; summary: Summary | null; error: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(layer.url, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error("Grid request failed"); return response.json(); })
      .then(data => {
        if (!Array.isArray(data.features)) throw new Error("Grid data unavailable");
        const summary = summarizeFreeFlowChanges(data.features);
        if (!controller.signal.aborted) setResult({ url: layer.url, summary, error: false });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ url: layer.url, summary: null, error: true }); });
    return () => controller.abort();
  }, [layer.url]);

  const current = result?.url === layer.url ? result : null;
  const summary = current?.summary;
  const countLabel = (count: number) => `${count.toLocaleString()} (${summary?.total ? (100 * count / summary.total).toFixed(1) : "0.0"}%)`;
  const scenario = `${layer.workspace === "historical" ? "Historical · " : ""}${layer.scenario ?? "Selected scenario"}`;

  return <section className="legend-layer freeflow-change-legend" aria-label={`${scenario} MVC travel-time change legend`}>
    <h3>MVC travel-time change by grid</h3>
    <p className="change-scenario">{scenario}</p>
    <p className="change-caption">Modeled free-flow travel · change in seconds</p>
    <table className="change-band-table">
      <thead><tr><th scope="col">Travel-time change</th><th scope="col">Grids (%)</th></tr></thead>
      <tbody>
        {FREE_FLOW_CHANGE_BANDS.map((band, index) => <tr key={band.label}>
          <th scope="row"><span className="change-band-label"><span className="legend-swatch" style={{ background: band.color }} />{band.label}</span></th>
          <td>{summary ? countLabel(summary.counts[index]) : "—"}</td>
        </tr>)}
        {!!summary?.missing && <tr><th scope="row"><span className="change-band-label"><span className="legend-swatch" style={{ background: NO_DATA_COLOR }} />No comparison</span></th><td>{countLabel(summary.missing)}</td></tr>}
      </tbody>
    </table>
    <p className="change-caption" role="status">{summary ? `${summary.total.toLocaleString()} grids · same scale across scenarios.` : current?.error ? "Grid counts unavailable. Color scale still applies." : "Loading grid counts…"}</p>
    <details className="change-explanation">
      <summary>How to read this layer</summary>
      <p>Each cell compares revised modeled travel time with its existing-service baseline. Change = revised − existing: negative means faster. Green is faster; red is slower. Unchanged means within ±0.05 seconds, a rounding tolerance.</p>
      <p>Percentages count grids equally, not incidents or predicted demand. They are not a network-wide travel-time improvement. Free-flow travel excludes traffic delays, dispatch and crew turnout. Click a grid for its before-and-after times.</p>
      <p>One change-grid scenario is shown at a time. Select another scenario’s change grid to switch.</p>
    </details>
  </section>;
}
