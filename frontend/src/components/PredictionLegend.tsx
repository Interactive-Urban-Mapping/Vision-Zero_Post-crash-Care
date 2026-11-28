import { predictionDescription } from "../predictionLayers";
import type { LayerDefinition } from "../types";

export function PredictionLegend({ layer }: { layer: LayerDefinition }) {
  if (layer.legend?.type !== "ramp") return null;
  const { category, model } = predictionDescription(layer.id);
  return <section className="legend-layer prediction-legend" aria-label={`${category} ${model} prediction legend`}>
    <h3>{category} predicted incident intensity</h3>
    <p className="change-scenario">{model}</p>
    <p className="change-caption">Relative intensity within this layer</p>
    <div className="prediction-ramp" style={{ background: `linear-gradient(90deg, ${layer.legend.colors.join(", ")})` }} />
    <div className="prediction-ticks" aria-label="Normalized intensity from zero to one">
      {["0", "0.2", "0.4", "0.6", "0.8", "1"].map((value, index) => <span key={value} style={{ left: `${index * 20}%` }}>{value}</span>)}
    </div>
    <div className="prediction-endpoints"><span>Lowest</span><span>Highest</span></div>
    <p className="change-caption">{layer.featureCount.toLocaleString()} valid cells · 120 m source grid</p>
    <p className="prediction-scale-note">Each layer has its own 0–1 scale. The same color across models or categories does not imply the same absolute intensity.</p>
    <details className="change-explanation">
      <summary>How to read this layer</summary>
      <p>Colors show the original min–max normalized predictions, not incident counts or probabilities. Transparent areas have no valid prediction.</p>
      <p>At close zoom, each square is an original raster cell. No additional smoothing is applied. Only one prediction or time-grid surface is shown at a time to keep colors from blending.</p>
      <p>Selecting a prediction hides other filled map layers. Selecting another filled layer turns the prediction off; reference points and outlines remain available.</p>
    </details>
  </section>;
}
