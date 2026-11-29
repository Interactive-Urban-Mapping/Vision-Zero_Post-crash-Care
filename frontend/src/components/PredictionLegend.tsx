import { predictionDescription } from "../predictionLayers";
import type { LayerDefinition } from "../types";

export function PredictionLegend({ layer }: { layer: LayerDefinition }) {
  if (layer.legend?.type !== "ramp") return null;
  const { category, model } = predictionDescription(layer.id);
  return <section className="legend-layer prediction-legend" aria-label={`${category} ${model} prediction legend`}>
    <h3>{category} predicted incident intensity</h3>
    <p className="change-scenario">{model}</p>
    <p className="change-caption">Relative intensity · 0–1 within each layer</p>
    <div className="prediction-ramp" style={{ background: `linear-gradient(90deg, ${layer.legend.colors.join(", ")})` }} />
    <div className="prediction-ticks" aria-label="Normalized intensity from zero to one">
      {["0", "0.2", "0.4", "0.6", "0.8", "1"].map((value, index) => <span key={value} style={{ left: `${index * 20}%` }}>{value}</span>)}
    </div>
    <div className="prediction-endpoints"><span>Lowest</span><span>Highest</span></div>
    <p className="change-caption">{layer.featureCount.toLocaleString()} cells · 120 m grid</p>
  </section>;
}
