import { useEffect, useState } from "react";
import { RESPONSE_TIME_NO_DATA_COLOR, responseTimeBands, responseTimeCategory, responseTimePaletteName, summarizeResponseTimes } from "../responseTime";
import type { LayerDefinition } from "../types";

type Summary = ReturnType<typeof summarizeResponseTimes>;

export function ResponseTimeLegend({ layer }: { layer: LayerDefinition }) {
  const [result, setResult] = useState<{ url: string; summary: Summary | null; error: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(layer.url, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error("Response-time request failed"); return response.json(); })
      .then(data => {
        if (!Array.isArray(data.features)) throw new Error("Response-time data unavailable");
        const summary = summarizeResponseTimes(data.features);
        if (!controller.signal.aborted) setResult({ url: layer.url, summary, error: false });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ url: layer.url, summary: null, error: true }); });
    return () => controller.abort();
  }, [layer.url]);

  const current = result?.url === layer.url ? result : null;
  const summary = current?.summary;
  const category = responseTimeCategory(layer.id);
  const bands = responseTimeBands(layer.id);
  const paletteName = responseTimePaletteName(layer.id);
  const countLabel = (count: number) => `${count.toLocaleString()} (${summary?.total ? (100 * count / summary.total).toFixed(1) : "0.0"}%)`;

  return <section className="legend-layer response-time-legend" aria-label={`${category} recorded response-time legend`}>
    <h3>{category} response time</h3>
    <p className="change-scenario">Recorded data · average per grid</p>
    <p className="change-caption">Darker {paletteName} = longer response time</p>
    <table className="change-band-table">
      <thead><tr><th scope="col">Average per grid</th><th scope="col">Grids (%)</th></tr></thead>
      <tbody>
        {bands.map((band, index) => <tr key={band.label}>
          <th scope="row"><span className="change-band-label"><span className="legend-swatch" style={{ background: band.color }} />{band.label}</span></th>
          <td>{summary ? countLabel(summary.counts[index]) : "—"}</td>
        </tr>)}
        {!!summary?.missing && <tr><th scope="row"><span className="change-band-label"><span className="legend-swatch" style={{ background: RESPONSE_TIME_NO_DATA_COLOR }} />No recorded average</span></th><td>{countLabel(summary.missing)}</td></tr>}
      </tbody>
    </table>
    <p className="change-caption" role="status">{summary ? `${summary.total.toLocaleString()} represented grids · same minute bands for MVC and Non-MVC.` : current?.error ? "Grid counts unavailable. Color scale still applies." : "Loading grid counts…"}</p>
    <details className="change-explanation">
      <summary>How to read this layer</summary>
      <p>Each cell averages the study’s historical response-time records, which were preprocessed to cap extreme values. These are recorded response values, rather than modeled free-flow travel estimates. The minute bands describe the data; they are not service targets.</p>
      <p>Percentages count represented grids equally, not incidents. A grid with few incidents can have a less stable average. Click a grid for its incident count and median.</p>
      <p>Only one response-time or travel-time-change grid is shown at a time. Select the other category to compare using the same minute bands. Areas without a grid are not zero response time.</p>
    </details>
  </section>;
}
