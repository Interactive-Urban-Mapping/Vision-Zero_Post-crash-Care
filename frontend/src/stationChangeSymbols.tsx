import type { Map } from "maplibre-gl";

// Shared geometry keeps map markers and legend symbols consistent.
const symbols = [
  { status: "Improved", id: "travel-improved", color: "#238443", path: "M23 7H41V32H54L32 57L10 32H23Z" },
  { status: "Worsened", id: "travel-worsened", color: "#b77909", path: "M23 57H41V32H54L32 7L10 32H23Z" },
  { status: "Unchanged", id: "travel-unchanged", color: "#64748b", path: "M32 10L54 32L32 54L10 32Z" },
  { status: "No MVC demand for comparison", id: "travel-unavailable", color: "#94a3b8", path: "M16 10L32 26L48 10L54 16L38 32L54 48L48 54L32 38L16 54L10 48L26 32L10 16Z" },
];

export const isStationChangeLayer = (id: string) => id.endsWith("_station_changes");

export function addStationChangeSymbols(map: Map, source: string, opacity: number) {
  for (const symbol of symbols) {
    if (map.hasImage(symbol.id)) continue;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const context = canvas.getContext("2d")!;
    const shape = new Path2D(symbol.path);
    context.fillStyle = symbol.color;
    context.strokeStyle = "#ffffff";
    context.lineWidth = 5;
    context.lineJoin = "round";
    context.stroke(shape);
    context.fill(shape);
    map.addImage(symbol.id, context.getImageData(0, 0, 64, 64), { pixelRatio: 2 });
  }
  map.addLayer({
    id: `${source}-symbol`, type: "symbol", source,
    layout: {
      "icon-image": ["match", ["get", "Status"],
        "Improved", "travel-improved", "Worsened", "travel-worsened",
        "Unchanged", "travel-unchanged", "travel-unavailable"],
      "icon-size": ["step", ["to-number", ["get", "Abs_Change"], 0], 0.7, 10.01, 0.9, 30.01, 1.1, 60.01, 1.3],
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "icon-pitch-alignment": "viewport",
      "icon-rotation-alignment": "viewport",
    },
    paint: { "icon-opacity": opacity },
  });
}

export function StationChangeSymbol({ status, size = 18 }: { status: string; size?: number }) {
  const symbol = symbols.find(item => item.status === status) ?? symbols[3];
  return <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ flexShrink: 0 }}><path d={symbol.path} fill={symbol.color} stroke="#fff" strokeWidth="3" strokeLinejoin="round" /></svg>;
}
