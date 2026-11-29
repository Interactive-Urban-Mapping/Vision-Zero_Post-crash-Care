import { addStationChangeSymbols, isStationChangeLayer } from "./stationChangeSymbols";
import { StationChangeLegend } from "./components/StationChangeLegend";
import { MAP_STYLE, BUILDING_3D_LAYER_ID, BUILDING_3D_MIN_ZOOM, allocationLayerPrefix, manualAllocationSourceIds } from "./mapConfig";
import { popupHtml, stationComparisonPopup } from "./mapPopups";
import { freeFlowChangeColorExpression, isFreeFlowChangeLayer } from "./freeFlowChange";
import { FreeFlowChangeLegend } from "./components/FreeFlowChangeLegend";
import { isResponseTimeLayer, responseTimeBands, responseTimeCategory, responseTimeColorExpression } from "./responseTime";
import { ResponseTimeLegend } from "./components/ResponseTimeLegend";
import { isPredictionLayer } from "./predictionLayers";
import { PredictionLegend } from "./components/PredictionLegend";
import type { StationPopupContext } from "./comparison";
import { ScenarioComparison } from "./components/ScenarioComparison";
import type { GeoJsonCollection } from "./types";
import type { Workspace, BasemapMode, Study, LayerDefinition, TravelTimeRow, ContextInfoData, AnalysisData } from "./types";
import { isStationZeroLabel, stationSortValue, averageNumbers, numericValue, manualWeightedAverage, displayLabel } from "./formatting";
import { AttributeTable } from "./components/AttributeTable";
import { TimeDefinitions } from "./components/TimeDefinitions";
import { layerDisplayName } from "./layerLabels";
import { valueLabel, CoverageLineChart, TravelTimeChart, StationAnalysisChart, ManualScenarioSummary, ManualStationAnalysisChart, ScenarioBarChart, ExistingMetricLineChart } from "./components/Charts";
import { useEffect, useMemo, useRef, useState } from "react";

import maplibregl, { Map } from "maplibre-gl";

import type { ManualAllocationGeoJSON, ManualAllocationResult } from "./manualOptimizer";

const DEFAULT_WEIGHTS = { mvcTime: 0.60, mvcPaths: 0.20, nonMvcTime: 0.20 };
const DEFAULT_MANUAL_SETTINGS = { mvcLower: 0, mvcUpper: 1.3, nonMvcLower: 0, nonMvcUpper: 1.3, maxPaths: 250 as 250 | 500 };

const API_URL = import.meta.env.VITE_API_URL as string | undefined;

const assetUrl = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}`;

const FALLBACK_STUDY: Study = {

  id: "toronto",

  label: "A Decision-Intelligence Framework for Resilient Emergency Response to Motor Vehicle Collisions within Vision Zero Post-Crash Care",

  map_center: [-79.38, 43.70],

  default_zoom: 10,

};

const workspaceCopy: Record<Workspace, { title: string; description: string }> = {

  context: {

    title: "City Context",

    description: "",

  },

  historical: {

    title: "Model 01: Historical Allocation",

    description: "Historical incident allocation with separate MVC and Non-MVC workload capacity bands",

  },

  ml: {

    title: "Model 02: Proactive Allocation",

    description: "Predicted incident intensity with shared territory area capacity bands",

  },

  manual: {

    title: "Historical User-Defined Weights Allocation",

    description: "Weighted user-based optimization",

  },

};

type ManualVisibleKey = keyof typeof manualAllocationSourceIds;

const stationPalette = [

  "#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#7f7f7f",

  "#bcbd22", "#17becf", "#2563eb", "#ea580c", "#16a34a", "#dc2626", "#7c3aed", "#0891b2",

  "#be123c", "#4d7c0f", "#0f766e", "#9333ea", "#b45309", "#0369a1", "#9f1239", "#475569",

];

const defaultVisibleLayerIds: Record<Workspace, string[]> = {

  context: ["city_boundary", "fire_stations"],

  historical: [],

  ml: [],

  manual: [],

};

const openingVisibleLayerIds = new Set(["city_boundary", "fire_stations"]);

const isTimeGridLayer = (id: string) => isFreeFlowChangeLayer(id) || isResponseTimeLayer(id);
const isQuantitativeSurface = (id: string) => isTimeGridLayer(id) || isPredictionLayer(id);
const hasThematicFill = (layer: LayerDefinition) => layer.kind === "raster" || (layer.kind === "fill" && layer.opacity > 0);

function layerWorkspace(layer: LayerDefinition): Workspace {

  if (layer.workspace) return layer.workspace;

  return layer.id.startsWith(allocationLayerPrefix) ? "historical" : "context";

}

function layerSortKey(layer: LayerDefinition) {

  const id = layer.id;

  if (id === "existing_mvc_incidents") return 1;

  if (id === "existing_non_mvc_incidents") return 2;

  if (id === "existing_mvc_response_time") return 3;

  if (id === "existing_non_mvc_response_time") return 4;

  if (id === "mvc_incidents") return 10;

  if (id === "mvc_density_raster") return 11;

  if (id === "non_mvc_incidents") return 20;

  if (id === "non_mvc_density_raster") return 21;

  if (id === "centrelines") return 30;

  if (id === "street_intensity_raster") return 31;

  if (id === "ml_mvc_rf_prediction") return 10;

  if (id === "ml_mvc_xgb_prediction") return 11;

  if (id === "ml_non_mvc_rf_prediction") return 20;

  if (id === "ml_non_mvc_xgb_prediction") return 21;

  if (id.startsWith("allocation_")) return 30;

  return 0;

}

function allocationGroupTitle(workspace: Workspace) {

  if (workspace === "historical" || workspace === "ml") return "Scenarios";

  return "";

}

function scenarioModelDescription(workspace: Workspace) {

  if (workspace === "historical") {

    return "Workload bands: 90–110% or 80–120%; up to 250 or 500 MVC paths within 240 s. Severity-weighted travel times. Station 335: no minimum workload; all upper limits apply. Travel limit: fastest station travel time + 5 min.";

  }

  if (workspace === "ml") {

    return "Territory area bands: 90–110% or 80–120%; up to 250 or 500 MVC paths within 240 s. Travel and path averages weighted by predicted demand. Station 335: no minimum area; all upper limits apply. Travel limit: fastest station travel time + 5 min.";

  }

  return "";

}

function allocationScenarioGroups(layers: LayerDefinition[]) {

  const groups: Record<string, LayerDefinition[]> = {};

  layers.forEach((layer) => {

    const title = layer.scenarioTitle ?? layer.scenario ?? "Scenario 1";

    groups[title] = [...(groups[title] ?? []), layer];

  });

  // Keep each model's station arrows with its allocation and grid layers.
  const modelOrder = (layer: LayerDefinition) => layer.id.startsWith("allocation_ml_xgb_") ? 1 : 0;
  for (const scenarioLayers of Object.values(groups)) {
    scenarioLayers.sort((a, b) => modelOrder(a) - modelOrder(b));
  }

  return Object.entries(groups);

}

function groupedLayerRows(layers: LayerDefinition[]) {

  const rows: Array<{ type: "single"; layer: LayerDefinition } | { type: "group"; title: string; layers: LayerDefinition[] }> = [];

  const grouped = new Set<string>();

  layers.forEach((layer) => {

    if (!layer.layerGroup) {

      rows.push({ type: "single", layer });

      return;

    }

    if (grouped.has(layer.layerGroup)) return;

    grouped.add(layer.layerGroup);

    rows.push({ type: "group", title: displayLabel(layer.layerGroup), layers: layers.filter((item) => item.layerGroup === layer.layerGroup) });

  });

  return rows;

}

const fireStationVisibleFilter = [

  "all",

  ["!=", ["to-string", ["get", "STATION10"]], "0"],

  ["!=", ["to-string", ["get", "STATION10"]], "0.0"],

  ["!=", ["downcase", ["to-string", ["get", "STATION10"]]], "station 0"],

] as any;

function addLayer(map: Map, layer: LayerDefinition) {

  if (layer.kind === "raster") {

    if (!map.getSource(layer.id) && layer.coordinates) {

      map.addSource(layer.id, { type: "image", url: layer.url, coordinates: layer.coordinates });

    }

    if (!map.getLayer(`${layer.id}-raster`)) {

      map.addLayer({

        id: `${layer.id}-raster`,

        type: "raster",

        source: layer.id,

        paint: {
          "raster-opacity": isPredictionLayer(layer.id) ? 1 : layer.opacity,
          ...(isPredictionLayer(layer.id) ? { "raster-resampling": "nearest" as const } : {}),
        },

      });

    }

    return;

  }

  if (!map.getSource(layer.id)) {

    map.addSource(layer.id, { type: "geojson", data: layer.url });

  }

  if (isStationChangeLayer(layer.id)) {
    addStationChangeSymbols(map, layer.id, layer.opacity);
    return;
  }

  if (layer.kind === "fill") {

    const quantileValue = layer.colorRampBy ? ["to-number", ["get", layer.colorRampBy], 0] : null;

    const fillColor = isFreeFlowChangeLayer(layer.id)
      ? freeFlowChangeColorExpression()
      : isResponseTimeLayer(layer.id)
      ? responseTimeColorExpression(layer.id)
      : layer.colorRampBy && layer.legend?.type === "quantile"

      ? [

          "case",

          ...layer.legend.breaks.flatMap((breakValue, index) => [["<=", quantileValue, breakValue], layer.legend?.colors[index] ?? layer.color ?? "#94a3b8"]),

          layer.legend.colors[layer.legend.colors.length - 1],

        ]

      : layer.colorRampBy && layer.legend?.type === "ramp"

      ? [

          "interpolate",

          ["linear"],

          ["to-number", ["get", layer.colorRampBy], layer.legend.min],

          layer.legend.min,

          layer.legend.colors[0],

          (layer.legend.min + layer.legend.max) / 2,

          layer.legend.colors[Math.floor(layer.legend.colors.length / 2)],

          layer.legend.max,

          layer.legend.colors[layer.legend.colors.length - 1],

        ]

      : layer.colorBy && layer.colorMap

      ? ["match", ["to-string", ["get", layer.colorBy]], ...Object.entries(layer.colorMap).flatMap(([value, color]) => [value, color]), layer.color ?? "#94a3b8"]

      : layer.color ?? "#94a3b8";

    map.addLayer({

      id: `${layer.id}-fill`,

      type: "fill",

      source: layer.id,

      paint: { "fill-color": fillColor as any, "fill-opacity": layer.opacity },

    });

    map.addLayer({

      id: `${layer.id}-line`,

      type: "line",

      source: layer.id,

      paint: { "line-color": layer.lineColor ?? layer.color ?? "#64748b", "line-width": layer.lineWidth ?? 1.2, "line-opacity": layer.lineOpacity ?? 0.85 },

    });

  }

  if (layer.kind === "line") {

    map.addLayer({

      id: `${layer.id}-line`,

      type: "line",

      source: layer.id,

      paint: { "line-color": layer.color ?? "#64748b", "line-width": 1, "line-opacity": layer.opacity },

    });

  }

  if (layer.kind === "circle") {

    const isIncidentLayer = layer.id === "mvc_incidents" || layer.id === "non_mvc_incidents";

    const circleColor = layer.colorBy && layer.colorMap

      ? ["match", ["to-string", ["get", layer.colorBy]], ...Object.entries(layer.colorMap).flatMap(([value, color]) => [value, color]), layer.color ?? "#7c3aed"]

      : layer.color ?? "#7c3aed";

    const circleLayer: maplibregl.CircleLayerSpecification = {

      id: `${layer.id}-circle`,

      type: "circle",

      source: layer.id,

      paint: {

        "circle-color": circleColor as any,

        "circle-radius": layer.sizeBy ? ["step", ["to-number", ["get", layer.sizeBy], 0], 4, 10.01, 6, 30.01, 9, 60.01, 13] : layer.id === "fire_stations"

          ? ["interpolate", ["linear"], ["zoom"], 9, 5, 13, 8]

          : isIncidentLayer

            ? ["interpolate", ["linear"], ["zoom"], 9, 3.2, 13, 6.2]

            : ["interpolate", ["linear"], ["zoom"], 9, 2, 13, 5],

        "circle-opacity": isIncidentLayer ? Math.max(layer.opacity, 0.78) : layer.opacity,

        "circle-stroke-color": "#ffffff",

        "circle-stroke-width": layer.id === "fire_stations" ? 1.4 : isIncidentLayer ? 0.9 : 0.7,

      },

    };

    if (layer.id === "fire_stations") circleLayer.filter = fireStationVisibleFilter;

    map.addLayer(circleLayer);

    if (layer.id === "fire_stations") {

      map.addLayer({

        id: `${layer.id}-label`,

        type: "symbol",

        source: layer.id,

        filter: fireStationVisibleFilter,

        layout: {

          "text-field": ["to-string", ["get", "STATION10"]],

          "text-font": ["Noto Sans Regular"],

          "text-size": 12,

          "text-offset": [0, 1.25],

          "text-anchor": "top",

          "text-allow-overlap": false,

        },

        paint: {

          "text-color": "#7f1d1d",

          "text-halo-color": "#ffffff",

          "text-halo-width": 1.4,

        },

      });

    }

  }

}

function setLayerVisibility(map: Map, layer: LayerDefinition, visible: boolean) {

  [`${layer.id}-fill`, `${layer.id}-line`, `${layer.id}-circle`, `${layer.id}-symbol`, `${layer.id}-label`, `${layer.id}-raster`].forEach((id) => {

    if (map.getLayer(id)) {

      map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");

    }

  });

}

function bringFireStationsToFront(map: Map) {

  ["fire_stations-circle", "fire_stations-label"].forEach((id) => {

    if (map.getLayer(id)) map.moveLayer(id);

  });

}

function bringIncidentPointsToFront(map: Map) {

  ["mvc_incidents-circle", "non_mvc_incidents-circle"].forEach((id) => {

    if (map.getLayer(id)) map.moveLayer(id);

  });

}

function bringReferenceLayersToFront(map: Map) {

  ["service_area-fill", "service_area-line"].forEach((id) => {

    if (map.getLayer(id)) map.moveLayer(id);

  });

  bringIncidentPointsToFront(map);

  bringFireStationsToFront(map);
  // Keep change symbols visible above the ordinary station dots.
  for (const layer of map.getStyle().layers) {
    if (layer.id.endsWith("_station_changes-symbol")) map.moveLayer(layer.id);
  }

}

function renderedLayerIds(layer: LayerDefinition) {

  if (isStationChangeLayer(layer.id)) return [`${layer.id}-symbol`];

  if (layer.kind === "raster") return [];

  if (layer.kind === "fill") return [`${layer.id}-fill`, `${layer.id}-line`];

  if (layer.kind === "line") return [`${layer.id}-line`];

  return [`${layer.id}-circle`];

}

function clickableLayerIds(map: Map, layers: LayerDefinition[], visibleLayers: Record<string, boolean>) {

  const priority = ["fire_stations", "mvc_incidents", "non_mvc_incidents", "service_area", "centrelines"];

  const orderedLayers = [

    ...priority.flatMap((layerId) => layers.filter((layer) => layer.id === layerId)),

    ...layers.filter((layer) => layer.id.startsWith("existing_")),

    ...layers.filter((layer) => layer.id.startsWith(allocationLayerPrefix)),

  ];

  return orderedLayers

    .filter((layer) => visibleLayers[layer.id] ?? false)

    .flatMap(renderedLayerIds)

    .filter((id) => map.getLayer(id));

}

function manualStationColors(result: ManualAllocationResult | null) {

  if (!result) return {};

  const stations = Array.from(new Set(

    [...result.mvcGeojson.features, ...result.nonMvcGeojson.features]

      .map((feature) => String(feature.properties.Allocated_Station ?? ""))

      .filter((station) => station && !isStationZeroLabel(station)),

  )).sort((a, b) => {

    const aValue = stationSortValue(a);

    const bValue = stationSortValue(b);

    return typeof aValue === "number" && typeof bValue === "number" ? aValue - bValue : String(aValue).localeCompare(String(bValue));

  });

  return Object.fromEntries(stations.map((station, index) => [station, stationPalette[index % stationPalette.length]]));

}

function manualFillColorExpression(colorMap: Record<string, string>) {

  const entries = Object.entries(colorMap).flatMap(([station, color]) => [station, color]);

  return ["match", ["to-string", ["get", "Allocated_Station"]], ...entries, "#cbd5e1"] as any;

}

function geometryPolygons(geometry: unknown) {

  const item = geometry as { type?: string; coordinates?: unknown[] } | null;

  if (!item) return [];

  if (item.type === "Polygon") return [item.coordinates ?? []];

  if (item.type === "MultiPolygon") return item.coordinates ?? [];

  return [];

}

function dissolveManualAllocation(collection: ManualAllocationResult["mvcGeojson"]): ManualAllocationGeoJSON {

  const groups = new globalThis.Map<string, {

    polygons: unknown[];

    demandType: unknown;

    gridCount: number;

    incidents: number;

    workload: number;

    freeFlow: number[];

    service: number[];

    paths: number[];

  }>();

  collection.features.forEach((feature) => {

    const station = String(feature.properties.Allocated_Station ?? "").trim();

    if (!station || isStationZeroLabel(station)) return;

    const group = groups.get(station) ?? {

      polygons: [],

      demandType: feature.properties.Demand_Type,

      gridCount: 0,

      incidents: 0,

      workload: 0,

      freeFlow: [],

      service: [],

      paths: [],

    };

    group.polygons.push(...geometryPolygons(feature.geometry));

    group.gridCount += 1;

    group.incidents += numericValue(feature.properties.Unique_Incidents) ?? 0;

    group.workload += numericValue(feature.properties.Allocated_Service_Workload_sec) ?? 0;

    const freeFlow = numericValue(feature.properties.FreeFlow_Time_sec);

    const service = numericValue(feature.properties.Average_Service_Time_sec);

    const paths = numericValue(feature.properties.Effective_Path_Count_Under240);

    if (freeFlow !== null) group.freeFlow.push(freeFlow);

    if (service !== null) group.service.push(service);

    if (paths !== null) group.paths.push(paths);

    groups.set(station, group);

  });

  return {

    type: "FeatureCollection" as const,

    features: Array.from(groups.entries())

      .sort(([a], [b]) => {

        const aValue = stationSortValue(a);

        const bValue = stationSortValue(b);

        return typeof aValue === "number" && typeof bValue === "number" ? aValue - bValue : String(aValue).localeCompare(String(bValue));

      })

      .map(([station, group]) => ({

        type: "Feature" as const,

        geometry: { type: "MultiPolygon", coordinates: group.polygons },

        properties: {

          Demand_Type: group.demandType == null ? null : String(group.demandType),

          Allocated_Station: station,

          Grid_Count: group.gridCount,

          Unique_Incidents: Number(group.incidents.toFixed(2)),

          Allocated_Demand: Number((group.incidents > 0 ? group.incidents : group.gridCount).toFixed(2)),

          Density_Basis: group.incidents > 0 ? "Incident count" : "Allocated grid count",

          Allocated_Service_Workload_sec: Number(group.workload.toFixed(2)),

          Average_FreeFlow_Time_sec: manualWeightedAverage(collection.features.filter(f => String(f.properties.Allocated_Station) === station), "FreeFlow_Time_sec", "Severity_Weight"),

          Average_Service_Time_sec: averageNumbers(group.service) == null ? null : Number(averageNumbers(group.service)?.toFixed(2)),

          Average_Effective_Path_Count_Under240: manualWeightedAverage(collection.features.filter(f => String(f.properties.Allocated_Station) === station), "Effective_Path_Count_Under240"),

          Average_Paths_Weighting: "Incident count",

        },

      })),

  };

}

function legendItems(layer: LayerDefinition) {

  if (layer.legend?.type === "ramp") return [];

  if (layer.colorBy && layer.colorMap) {

    return Object.entries(layer.colorMap)

      .filter(([value]) => !isStationZeroLabel(value))

      .map(([value, color]) => ({ label: value, color }));

  }

  return [{ label: layerDisplayName(layer), color: layer.lineColor ?? layer.color ?? "#64748b" }];

}

function MapLegend({

  layers,

  visibleLayers,

  manualColorMap,

}: {

  layers: LayerDefinition[];

  visibleLayers: Record<string, boolean>;

  manualColorMap?: Record<string, string>;

}) {

  const [collapsed, setCollapsed] = useState(false);

  const legendPriority = (layer: LayerDefinition) => isStationChangeLayer(layer.id) ? 2 : isQuantitativeSurface(layer.id) ? 1 : 0;
  const visible = layers.filter((layer) => visibleLayers[layer.id] ?? false)
    .sort((a, b) => legendPriority(b) - legendPriority(a));

  const manualItems = Object.entries(manualColorMap ?? {});

  const visibleManualItems = manualItems.slice(0, 18);

  const activeLayerCount = visible.length + (manualItems.length > 0 ? 1 : 0);

  if (visible.length === 0 && manualItems.length === 0) return null;

  return (

    <div className={`map-legend ${collapsed ? "collapsed" : ""}`} aria-label="Map legend">

      <div className="legend-head">

        <p className="eyebrow">Legend</p>

        <div className="legend-head-actions">

          <span>{activeLayerCount} active {activeLayerCount === 1 ? "layer" : "layers"}</span>

          <button type="button" onClick={() => setCollapsed((value) => !value)} aria-expanded={!collapsed} title={collapsed ? "Expand legend" : "Collapse legend"}>

            {collapsed ? "+" : "-"}

          </button>

        </div>

      </div>

      {!collapsed && (

        <>

      {visible.map((layer) => {

        if (isStationChangeLayer(layer.id)) return <StationChangeLegend key={layer.id} layer={layer} />;

        if (isFreeFlowChangeLayer(layer.id)) return <FreeFlowChangeLegend key={layer.id} layer={layer} />;
        if (isResponseTimeLayer(layer.id)) return <ResponseTimeLegend key={layer.id} layer={layer} />;
        if (isPredictionLayer(layer.id)) return <PredictionLegend key={layer.id} layer={layer} />;

        const items = legendItems(layer);

        const visibleItems = items.slice(0, 12);

        return (

          <div className="legend-layer" key={layer.id}>

            <h3>{layerDisplayName(layer)}</h3>

            {layer.sizeBy && <p className="legend-stretch">Circle size: absolute travel-time change. Classes: ≤10, &gt;10–30, &gt;30–60, and &gt;60 seconds.</p>}

            {layer.legend?.type === "ramp" ? (

              <>

                <div className="legend-ramp" style={{ background: `linear-gradient(90deg, ${layer.legend.colors.join(", ")})` }} />

                <div className="legend-ramp-labels"><span>{layer.legend.min.toFixed(2)}</span><span>{layer.legend.max.toFixed(2)}</span></div>

                {layer.legend.stretch && <p className="legend-stretch">{layer.legend.stretch}</p>}

              </>

            ) : layer.legend?.type === "quantile" ? (

              <div className="legend-items quantile-legend-items">

                {layer.legend.colors.map((color, index) => (

                  <span className="legend-item" key={`${layer.id}-quantile-${index}`}>

                    <span className="legend-swatch" style={{ background: color, borderColor: color }} />

                    <span>{layer.legend?.type === "quantile" ? layer.legend.labels[index] : ""}</span>

                  </span>

                ))}

              </div>

            ) : (

              <div className="legend-items">

                {visibleItems.map((item) => (

                  <span className="legend-item" key={`${layer.id}-${item.label}`}>

                    <span className={layer.kind === "line" ? "legend-line" : "legend-swatch"} style={{ background: layer.kind === "line" ? undefined : item.color, borderColor: item.color }} />

                    <span>{item.label}</span>

                  </span>

                ))}

                {items.length > visibleItems.length && <span className="legend-more">+{items.length - visibleItems.length} more</span>}

              </div>

            )}

          </div>

        );

      })}

      {manualItems.length > 0 && (

        <div className="legend-layer">

          <h3>Manual allocation</h3>

          <div className="legend-items">

            {visibleManualItems.map(([station, color]) => (

              <span className="legend-item" key={`manual-${station}`}>

                <span className="legend-swatch" style={{ background: color, borderColor: color }} />

                <span>{station}</span>

              </span>

            ))}

            {manualItems.length > visibleManualItems.length && <span className="legend-more">+{manualItems.length - visibleManualItems.length} more</span>}

          </div>

        </div>

      )}

        </>

      )}

    </div>

  );

}

function MapPanel({

  study,

  layers,

  visibleLayers,

  workspace,

  manualResult,

  manualVisible,

  comparisonOverlay,
  popupContext,
  stationRequest,

  resetKey,

  onReset,

}: {

  study: Study | null;

  layers: LayerDefinition[];

  visibleLayers: Record<string, boolean>;

  workspace: Workspace;

  manualResult: ManualAllocationResult | null;

  manualVisible: Record<ManualVisibleKey, boolean>;

  comparisonOverlay: GeoJsonCollection | null;
  popupContext: StationPopupContext | null;
  stationRequest: {station: string; sequence: number} | null;

  resetKey: number;

  onReset: () => void;

}) {

  const mapNode = useRef<HTMLDivElement | null>(null);

  const mapWrap = useRef<HTMLDivElement | null>(null);

  const map = useRef<Map | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const comparisonPopup = useRef<maplibregl.Popup | null>(null);
  useEffect(() => {
    comparisonPopup.current?.remove();
    if (!map.current || !mapReady || !popupContext || !stationRequest) return;
    const location = popupContext.locations[stationRequest.station];
    if (!location) return;
    comparisonPopup.current = new maplibregl.Popup({maxWidth: "420px", closeOnClick: true})
      .setLngLat(location).setHTML(stationComparisonPopup(stationRequest.station, popupContext)).addTo(map.current);
    return () => {comparisonPopup.current?.remove();};
  }, [popupContext, stationRequest, mapReady, resetKey]);


  useEffect(() => {
    const current = map.current;
    if (!current || !mapReady) return;
    const sourceId = "comparison-territory";
    const source = current.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
    const collection = comparisonOverlay ?? {type: "FeatureCollection", features: []};
    if (source) source.setData(collection as Parameters<maplibregl.GeoJSONSource["setData"]>[0]);
    else {
      current.addSource(sourceId, {type: "geojson", data: collection as Parameters<maplibregl.GeoJSONSource["setData"]>[0]});
      current.addLayer({id: sourceId, type: "fill", source: sourceId, paint: {
        "fill-color": ["match", ["get", "Territory"], "MVC", "#2563eb", "Non-MVC", "#ea580c", "Both", "#9333ea", "#087f8c"],
        "fill-opacity": ["case", ["==", ["get", "Territory"], "Existing"], 0, 0.55], "fill-outline-color": "#ffffff"
      }});
      current.addLayer({id: `${sourceId}-boundary`, type: "line", source: sourceId,
        filter: ["==", ["get", "Territory"], "Existing"],
        paint: {"line-color": "#17212b", "line-width": 3, "line-dasharray": [3, 2]}
      });
    }
    current.moveLayer(sourceId);
    current.moveLayer(`${sourceId}-boundary`);
    if (comparisonOverlay?.features.length) {
      const bounds = new maplibregl.LngLatBounds();
      const extendCoordinates = (coordinates: unknown): void => {
        if (!Array.isArray(coordinates)) return;
        if (typeof coordinates[0] === "number" && typeof coordinates[1] === "number") {
          bounds.extend([coordinates[0], coordinates[1]]);
        } else coordinates.forEach(extendCoordinates);
      };
      comparisonOverlay.features.forEach(feature => extendCoordinates((feature.geometry as {coordinates?: unknown})?.coordinates));
      if (!bounds.isEmpty()) current.fitBounds(bounds, {padding: 55, maxZoom: 13, duration: 300});
    }
  }, [comparisonOverlay, mapReady, visibleLayers, manualResult]);

  const [basemapMode, setBasemapMode] = useState<BasemapMode>("osm");

  const [basemapMenuOpen, setBasemapMenuOpen] = useState(false);
  const predictionVisible = layers.some(layer => isPredictionLayer(layer.id) && visibleLayers[layer.id]);

  useEffect(() => {
    if (!map.current || !mapReady) return;
    // Quiet only the background map; prediction colors and values stay untouched.
    const quietBasemap = basemapMode === "3d" || predictionVisible;
    map.current.setPaintProperty("openstreetmap", "raster-saturation", quietBasemap ? -0.85 : 0);
    map.current.setPaintProperty("openstreetmap", "raster-contrast", quietBasemap ? -0.15 : 0);
    map.current.setPaintProperty("openstreetmap", "raster-brightness-min", quietBasemap ? 0.12 : 0);
    map.current.setPaintProperty("openstreetmap", "raster-brightness-max", quietBasemap ? 0.98 : 1);
  }, [basemapMode, predictionVisible, mapReady]);

  useEffect(() => {

    if (!mapNode.current || !study || map.current) return;

    setMapReady(false);

    const nextMap = new maplibregl.Map({

      container: mapNode.current,

      style: MAP_STYLE,

      center: study.map_center,

      zoom: study.default_zoom,

    });

    map.current = nextMap;

    nextMap.addControl(new maplibregl.NavigationControl(), "top-right");

    nextMap.once("load", () => setMapReady(true));

    return () => {

      nextMap.remove();

      map.current = null;

      setMapReady(false);

    };

  }, [study]);

  useEffect(() => {

    if (!map.current || !mapReady) return;

    const currentMap = map.current;

    const is3D = basemapMode === "3d";

    if (is3D) {

      if (!currentMap.getLayer(BUILDING_3D_LAYER_ID) && currentMap.getSource("openmaptiles")) {

        currentMap.addLayer({

          id: BUILDING_3D_LAYER_ID,

          type: "fill-extrusion",

          source: "openmaptiles",

          "source-layer": "building",

          minzoom: BUILDING_3D_MIN_ZOOM,

          filter: ["!", ["has", "hide_3d"]],

          paint: {

            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],

            "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 0], 0, "#c7d7df", 40, "#91b0c0", 150, "#547d96"],

            "fill-extrusion-height": ["coalesce", ["get", "render_height"], 0],

            "fill-extrusion-opacity": 0.88,

          },

        });

        bringReferenceLayersToFront(currentMap);

      }

      currentMap.easeTo({ pitch: 50, bearing: -15, zoom: Math.max(currentMap.getZoom(), BUILDING_3D_MIN_ZOOM), duration: 700 });

    } else {

      if (currentMap.getLayer(BUILDING_3D_LAYER_ID)) currentMap.removeLayer(BUILDING_3D_LAYER_ID);

      currentMap.easeTo({ pitch: 0, bearing: 0, duration: 500 });

    }

  }, [basemapMode, mapReady]);

  useEffect(() => {

    if (!map.current || !mapReady || layers.length === 0) return;

    const currentMap = map.current;

    const loadLayers = () => {

      layers.forEach((layer) => {

        const isVisible = visibleLayers[layer.id] ?? false;

        if (isVisible && !currentMap.getSource(layer.id)) addLayer(currentMap, layer);

        if (currentMap.getSource(layer.id)) setLayerVisibility(currentMap, layer, isVisible);

      });

      layers.filter(layer => isQuantitativeSurface(layer.id) && visibleLayers[layer.id]).forEach(layer => {
        const ids = layer.kind === "raster" ? [`${layer.id}-raster`] : renderedLayerIds(layer);
        ids.forEach(id => { if (currentMap.getLayer(id)) currentMap.moveLayer(id); });
      });
      bringReferenceLayersToFront(currentMap);

    };

    loadLayers();

  }, [layers, visibleLayers, mapReady]);

  useEffect(() => {

    if (!map.current || !study) return;

    map.current.easeTo({ center: study.map_center, zoom: study.default_zoom, duration: 450 });

  }, [resetKey, study]);

  useEffect(() => {

    const resizeMap = () => window.setTimeout(() => map.current?.resize(), 120);

    document.addEventListener("fullscreenchange", resizeMap);

    return () => document.removeEventListener("fullscreenchange", resizeMap);

  }, []);

  async function toggleFullscreen() {

    const element = (mapWrap.current?.closest(".app-shell") as HTMLElement | null) ?? (mapWrap.current?.closest(".workspace") as HTMLElement | null) ?? mapWrap.current;

    if (!element) return;

    if (document.fullscreenElement) {

      await document.exitFullscreen();

    } else {

      await element.requestFullscreen();

    }

  }

  useEffect(() => {

    if (!map.current || !mapReady) return;

    const currentMap = map.current;

    const updateManualLayer = () => {

      const removeManualLayer = (sourceId: string) => {

        if (currentMap.getLayer(`${sourceId}-line`)) currentMap.removeLayer(`${sourceId}-line`);

        if (currentMap.getLayer(`${sourceId}-fill`)) currentMap.removeLayer(`${sourceId}-fill`);

        if (currentMap.getSource(sourceId)) currentMap.removeSource(sourceId);

      };

      const upsertManualLayer = (sourceId: string, data: ManualAllocationResult["mvcGeojson"], visible: boolean, fillColor: any, lineOpacity = 0.85, beforeId?: string) => {

        const source = currentMap.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;

        if (source) {

          source.setData(data as any);

          if (currentMap.getLayer(`${sourceId}-fill`)) {

            currentMap.setPaintProperty(`${sourceId}-fill`, "fill-color", fillColor);

            currentMap.setLayoutProperty(`${sourceId}-fill`, "visibility", visible ? "visible" : "none");

          }

          if (currentMap.getLayer(`${sourceId}-line`)) {

            currentMap.setPaintProperty(`${sourceId}-line`, "line-opacity", lineOpacity);

            currentMap.setLayoutProperty(`${sourceId}-line`, "visibility", visible ? "visible" : "none");

          }

          return;

        }

        currentMap.addSource(sourceId, { type: "geojson", data: data as any });

        currentMap.addLayer({

          id: `${sourceId}-fill`,

          type: "fill",

          source: sourceId,

          layout: { visibility: visible ? "visible" : "none" },

          paint: { "fill-color": fillColor, "fill-opacity": 0.58 },

        }, beforeId);

        currentMap.addLayer({

          id: `${sourceId}-line`,

          type: "line",

          source: sourceId,

          layout: { visibility: visible ? "visible" : "none" },

          paint: { "line-color": "#ffffff", "line-opacity": lineOpacity, "line-width": 0.7 },

        }, beforeId);

      };

      if (!manualResult) {

        Object.values(manualAllocationSourceIds).forEach(removeManualLayer);

        return;

      }

      const colorMap = manualStationColors(manualResult);

      const nonMvcDissolved = dissolveManualAllocation(manualResult.nonMvcGeojson);

      const mvcDissolved = dissolveManualAllocation(manualResult.mvcGeojson);

      const stationFill = manualFillColorExpression(colorMap);

      upsertManualLayer(manualAllocationSourceIds.nonMvc, nonMvcDissolved, manualVisible.nonMvc, stationFill, 0);

      upsertManualLayer(manualAllocationSourceIds.mvc, mvcDissolved, manualVisible.mvc, stationFill, 0);

      bringReferenceLayersToFront(currentMap);

    };

    // Source refreshes can make isStyleLoaded() false after the one-time load event.
    // mapReady tracks initialization, so results can be applied during those refreshes.
    updateManualLayer();

  }, [manualResult, manualVisible, mapReady]);

  useEffect(() => {

    if (!map.current || layers.length === 0) return;

    const currentMap = map.current;

    let highlightFrame: number | null = null;
    let popup: maplibregl.Popup | null = null;
    const highlightIds: string[] = [];
    const clearHighlight = () => {
      if (highlightFrame !== null) cancelAnimationFrame(highlightFrame);
      highlightFrame = null;
      highlightIds.splice(0).forEach(id => { if (currentMap.getLayer(id)) currentMap.removeLayer(id); });
    };
    const highlightStation = (station: string) => {
      const sources = layers.filter(layer => visibleLayers[layer.id] && layer.id.startsWith(allocationLayerPrefix) && layer.kind === "fill" && layer.label.toLowerCase().includes("area allocation") && currentMap.getSource(layer.id)).map(layer=>layer.id);
      Object.entries(manualAllocationSourceIds).forEach(([key,source])=>{if(manualResult && manualVisible[key as ManualVisibleKey] && currentMap.getSource(source)) sources.push(source);});
      if (!sources.length) return;
      const filter:any = ["==",["to-string",["get","Allocated_Station"]],station];
      const strokes:string[]=[];
      sources.forEach((source,index)=>{
        const halo=`station-highlight-${index}-halo`, line=`station-highlight-${index}-line`;
        currentMap.addLayer({id:halo,type:"line",source,filter,layout:{"line-join":"round","line-cap":"round"},paint:{"line-color":"#ffffff","line-width":7,"line-opacity":.9}});
        currentMap.addLayer({id:line,type:"line",source,filter,layout:{"line-join":"round","line-cap":"round"},paint:{"line-color":"#f5a623","line-width":3.5,"line-opacity":1}});
        highlightIds.push(halo,line);strokes.push(line);
      });
      bringFireStationsToFront(currentMap);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const started=performance.now();
      const pulse=(now:number)=>{
        const progress=Math.min(1,(now-started)/2400);
        const opacity=progress===1?1:.55+.45*(1+Math.cos(progress*Math.PI*4))/2;
        strokes.forEach(id=>{if(currentMap.getLayer(id)){currentMap.setPaintProperty(id,"line-opacity",opacity);currentMap.setPaintProperty(id,"line-width",progress===1?3.5:3.5+1.5*Math.sin(progress*Math.PI*2)**2);}});
        highlightFrame=progress<1?requestAnimationFrame(pulse):null;
      };
      highlightFrame=requestAnimationFrame(pulse);
    };

    const onClick = (event: maplibregl.MapMouseEvent) => {

      const activeLayerIds = [

        ...Object.entries(manualAllocationSourceIds)

          .filter(([key, sourceId]) => manualResult && manualVisible[key as keyof typeof manualVisible] && currentMap.getLayer(`${sourceId}-fill`))

          .map(([, sourceId]) => `${sourceId}-fill`),

        ...clickableLayerIds(currentMap, layers, visibleLayers),

      ];

      const features = currentMap.queryRenderedFeatures(event.point, { layers: activeLayerIds });

      const feature = features.find(item => isStationChangeLayer(String(item.source))) ?? features.find(item => item.source === "fire_stations") ?? features[0];
      popup?.remove();
      comparisonPopup.current?.remove();
      clearHighlight();
      if (!feature?.properties) return;
      if (feature.source === "fire_stations") {
        const station = Number(feature.properties.STATION10);
        if (Number.isFinite(station)) highlightStation(String(station));
        if (Number.isFinite(station) && popupContext) {
          comparisonPopup.current = new maplibregl.Popup({maxWidth: "420px"})
            .setLngLat(event.lngLat).setHTML(stationComparisonPopup(String(station), popupContext)).addTo(currentMap);
          comparisonPopup.current.on("close", clearHighlight);
          return;
        }

      }

      const layerId = String(feature.source);
      const content = popupHtml(layerId, feature.properties, layers.find(layer => layer.id === layerId)?.scenario);
      const gridPopupHeight = Math.max(120, Math.floor(currentMap.getContainer().clientHeight / 2) - 30);

      popup = new maplibregl.Popup({ maxWidth: "360px" })

        .setLngLat(event.lngLat)

        .setHTML(isTimeGridLayer(layerId) ? `<div style="max-height:${gridPopupHeight}px;overflow-y:auto">${content}</div>` : content)

        .addTo(currentMap);
      popup.on("close", clearHighlight);

    };

    const onMove = (event: maplibregl.MapMouseEvent) => {

      const activeLayerIds = [

        ...Object.entries(manualAllocationSourceIds)

          .filter(([key, sourceId]) => manualResult && manualVisible[key as keyof typeof manualVisible] && currentMap.getLayer(`${sourceId}-fill`))

          .map(([, sourceId]) => `${sourceId}-fill`),

        ...clickableLayerIds(currentMap, layers, visibleLayers),

      ];

      const features = currentMap.queryRenderedFeatures(event.point, { layers: activeLayerIds });

      currentMap.getCanvas().style.cursor = features.length > 0 ? "pointer" : "";

    };

    const onLeave = () => {

      currentMap.getCanvas().style.cursor = "";

    };

    currentMap.on("click", onClick);

    currentMap.on("mousemove", onMove);

    currentMap.on("mouseout", onLeave);

    return () => {

      popup?.remove();
      clearHighlight();
      currentMap.off("click", onClick);

      currentMap.off("mousemove", onMove);

      currentMap.off("mouseout", onLeave);

    };

  }, [layers, visibleLayers, manualResult, manualVisible, resetKey, popupContext]);

  const manualStationLegend = workspace === "manual" && manualResult && (manualVisible.mvc || manualVisible.nonMvc)

    ? manualStationColors(manualResult)

    : undefined;

  return (

    <div className="map-wrap" ref={mapWrap}>

      <div className="map" ref={mapNode} aria-label="Interactive scenario map" />

      <div className="map-control-stack" role="group" aria-label="Map view controls">

        <button type="button" className="map-icon-button" onClick={onReset} title="Reset map to the opening layer state">

          <img src={assetUrl("icons/reset.png")} alt="" aria-hidden="true" />

          <span className="sr-only">Reset map</span>

        </button>

        <button type="button" className="map-icon-button" onClick={toggleFullscreen} title="Show workspace fullscreen">

          <img src={assetUrl("icons/fullscreen.png")} alt="" aria-hidden="true" />

          <span className="sr-only">Show workspace fullscreen</span>

        </button>

      </div>

      <div className={`basemap-control ${basemapMenuOpen ? "open" : ""}`}>

        <button

          type="button"

          className="basemap-control-toggle"

          aria-label="Choose basemap"

          title="Choose basemap"

          aria-expanded={basemapMenuOpen}

          onClick={() => setBasemapMenuOpen((value) => !value)}

        >

          <svg viewBox="0 0 32 32" aria-hidden="true">

            <path className="basemap-icon-top" d="M16 4 28 11 16 18 4 11 16 4Z" />

            <path d="m4 15 12 7 12-7" />

            <path d="m4 20 12 7 12-7" />

          </svg>

        </button>

        {basemapMenuOpen && (

          <div className="basemap-options" role="radiogroup" aria-label="Basemap">

            <label>

              <input type="radio" name="basemap" checked={basemapMode === "osm"} onChange={() => setBasemapMode("osm")} />

              <span><strong>OpenStreetMap</strong><small>Regular map · default</small></span>

            </label>

            <label>

              <input type="radio" name="basemap" checked={basemapMode === "3d"} onChange={() => setBasemapMode("3d")} />

              <span><strong>3D buildings</strong><small>Buildings from zoom 14 · muted map</small></span>

            </label>

          </div>

        )}

      </div>

      <MapLegend layers={layers} visibleLayers={visibleLayers} manualColorMap={manualStationLegend} />

    </div>

  );

}

function LayerRow({

  layer,

  checked,

  onToggle,

  onTable,

  indented = false,

}: {

  layer: LayerDefinition;

  checked: boolean;

  onToggle: (checked: boolean) => void;

  onTable: () => void;

  indented?: boolean;

}) {

  return (

    <div className={`layer-row ${indented ? "indented" : ""}`}>

      <label className="layer-toggle">

        <input type="checkbox" checked={checked} onChange={(event) => onToggle(event.target.checked)} />

        <span className="swatch" style={{ background: isFreeFlowChangeLayer(layer.id) ? "linear-gradient(90deg, #31a354, #e2e8f0, #f97316)" : isResponseTimeLayer(layer.id) ? `linear-gradient(90deg, ${responseTimeBands(layer.id).map(band => band.color).join(", ")})` : isPredictionLayer(layer.id) && layer.legend ? `linear-gradient(90deg, ${layer.legend.colors.join(", ")})` : layer.color ?? "#64748b" }} />

        <span title={layerDisplayName(layer)}>{layerDisplayName(layer, indented)}</span>

        <small title={isPredictionLayer(layer.id) ? "Valid raster cells, not incident counts" : undefined}>{layer.featureCount.toLocaleString()}{isPredictionLayer(layer.id) ? " cells" : ""}</small>

      </label>

      {layer.kind !== "raster" && <button type="button" onClick={onTable}>Table</button>}

    </div>

  );

}

function defaultVisibleLayers(layers: LayerDefinition[], workspace: Workspace) {

  const defaults = new Set(defaultVisibleLayerIds[workspace]);

  return Object.fromEntries(

    layers

      .filter((layer) => layerWorkspace(layer) === workspace)

      .map((layer) => [layer.id, defaults.has(layer.id)]),

  );

}

function openingVisibleLayers(layers: LayerDefinition[]) {

  return Object.fromEntries(layers.map((layer) => [layer.id, openingVisibleLayerIds.has(layer.id)]));

}

function ContextInformationPanel({ data }: { data?: ContextInfoData }) {

  const incidentComposition = data?.incidentComposition;

  const travel = data?.existingTravelTime;

  const response = data?.existingResponseTime;

  const stationRows = data?.stationExistingFreeFlow ?? [];

  const stationResponseRows = data?.stationExistingResponse ?? [];

  type CombinedStationInfo = { station: string; freeFlow?: number | null; mvcResponse?: number | null; nonMvcResponse?: number | null };

  const stationMap = new globalThis.Map<string, CombinedStationInfo>(

    stationRows

      .map((row) => ({ station: String(row.station ?? "").trim(), freeFlow: row.averageExistingFreeFlowTimeSec }))

      .filter((row) => row.station)

      .map((row) => [row.station, { station: row.station, freeFlow: row.freeFlow, mvcResponse: null, nonMvcResponse: null }]),

  );

  stationResponseRows.forEach((row) => {

    const station = String(row.station ?? "").trim();

    if (!station) return;

    const item = stationMap.get(station) ?? { station, freeFlow: null, mvcResponse: null as number | null, nonMvcResponse: null as number | null };

    if (row.category === "MVC") item.mvcResponse = row.averageResponseTimeSecGridBased ?? null;

    else item.nonMvcResponse = row.averageResponseTimeSecGridBased ?? null;

    stationMap.set(station, item);

  });

  const combinedStationRows = Array.from(stationMap.values()).sort((a, b) => Number(a.station) - Number(b.station) || a.station.localeCompare(b.station));

  return (

    <div className="analysis-panel info-panel">

      <div className="information-heading"><span className="analysis-icon" aria-hidden="true">i</span><p className="eyebrow">Information</p></div>

      <h3>Existing incident composition</h3>

      {incidentComposition ? (

        <div className="incident-overview">
          <div className="incident-share-bar" role="img" aria-label={`MVC ${valueLabel(incidentComposition.mvcPercent)}%; Non-MVC ${valueLabel(incidentComposition.nonMvcPercent)}%`}>
            <span className="incident-share-mvc" style={{width:`${incidentComposition.mvcPercent}%`}} />
            <span className="incident-share-nonmvc" style={{width:`${incidentComposition.nonMvcPercent}%`}} />
          </div>
          <div className="incident-cards">
            <div className="incident-card mvc"><span className="incident-card-label">MVC</span><span className="incident-card-count">{incidentComposition.mvcCount.toLocaleString()}</span><span className="incident-card-meta">Count <span>Percentage <strong>{valueLabel(incidentComposition.mvcPercent)}%</strong></span></span></div>
            <div className="incident-card nonmvc"><span className="incident-card-label">Non-MVC</span><span className="incident-card-count">{incidentComposition.nonMvcCount.toLocaleString()}</span><span className="incident-card-meta">Count <span>Percentage <strong>{valueLabel(incidentComposition.nonMvcPercent)}%</strong></span></span></div>
          </div>
          <div className="incident-total"><span>Total</span><strong>{incidentComposition.totalCount.toLocaleString()}</strong><span>100.00%</span></div>
        </div>

      ) : <p className="small">Incident composition is not available.</p>}

      <ExistingMetricLineChart title="Modeled free-flow travel time · severity weighted" values={travel} />

      <ExistingMetricLineChart title="Recorded response time · incident weighted" values={response} />

      <h3>Existing averages by station</h3>
      <p className="chart-note">Free-flow travel is modeled and severity weighted. Recorded response times average the station’s grid means equally; the network response chart above weights by incident count.</p>

      {combinedStationRows.length > 0 ? (

        <div className="station-info-table">

          <table>

            <thead>

              <tr><th>Station</th><th>Modeled free-flow</th><th>MVC recorded response</th><th>Non-MVC recorded response</th></tr>

            </thead>

            <tbody>

              {combinedStationRows.map((row) => (

                <tr key={row.station}>

                  <td>{row.station}</td>

                  <td>{valueLabel(row.freeFlow)} sec</td>

                  <td>{valueLabel(row.mvcResponse)} sec</td>

                  <td>{valueLabel(row.nonMvcResponse)} sec</td>

                </tr>

              ))}

            </tbody>

          </table>

        </div>

      ) : (

        <p className="small">Station travel and response-time values are not available.</p>

      )}

    </div>

  );

}

function AnalysisPanel({

  workspace,

  data,

  manualRows,

  manualResult,

}: {

  workspace: Workspace;

  data: AnalysisData | null;

  manualRows: TravelTimeRow[];

  manualResult: ManualAllocationResult | null;

}) {

  const [showTravel, setShowTravel] = useState(true);


  const [showCapacity, setShowCapacity] = useState(false);

  const [showPaths, setShowPaths] = useState(false);
  const [showEntropy, setShowEntropy] = useState(false);
  const [showCoverage, setShowCoverage] = useState(false);
  const [showTraining, setShowTraining] = useState(false);

  const [showStation, setShowStation] = useState(false);

  useEffect(() => {

    if (workspace !== "historical" && workspace !== "ml") return;

    setShowTravel(true);


    setShowCapacity(false);

    setShowPaths(false);

    setShowStation(false);
    setShowTraining(false);

  }, [workspace]);

  if (workspace === "context") return <ContextInformationPanel data={data?.context} />;

  if (workspace === "manual") {

    return (

      <div className="analysis-panel">



        {manualRows.length > 0 && <TravelTimeChart rows={manualRows} />}

        <ManualScenarioSummary result={manualResult} />

        <ManualStationAnalysisChart result={manualResult} />

      </div>

    );

  }

  if (workspace !== "historical" && workspace !== "ml") return null;

  const tabData = data?.[workspace];

  return (

    <div className="analysis-panel">



      <p className="chart-note">Allocation Revision · Station 335 minimum exception; five-minute maximum detour relative to the fastest station. Upper capacity limits are unchanged.</p>
      <div className="analysis-toggle-group" aria-label="Analysis views">

        <label className="analysis-toggle"><input type="checkbox" checked={showTravel} onChange={(e) => setShowTravel(e.target.checked)} /><span className="toggle-icon">T</span><span>Travel time analysis</span></label>

        <label className="analysis-toggle"><input type="checkbox" checked={showStation} onChange={(e) => setShowStation(e.target.checked)} /><span className="toggle-icon">S</span><span>Station analysis</span></label>



        <label className="analysis-toggle"><input type="checkbox" checked={showPaths} onChange={(e) => setShowPaths(e.target.checked)} /><span className="toggle-icon">P</span><span>Network weighted average MVC paths</span></label>
        <label className="analysis-toggle"><input type="checkbox" checked={showEntropy} onChange={(e) => setShowEntropy(e.target.checked)} /><span className="toggle-icon">H</span><span>MVC path entropy</span></label>
        <label className="analysis-toggle"><input type="checkbox" checked={showCoverage} onChange={(e) => setShowCoverage(e.target.checked)} /><span className="toggle-icon">C</span><span>Weighted travel-time coverage</span></label>
        {workspace === "ml" && <label className="analysis-toggle"><input type="checkbox" checked={showTraining} onChange={(e) => setShowTraining(e.target.checked)} /><span className="toggle-icon">ML</span><span>ML training and independent temporal test</span></label>}
        <label className="analysis-toggle"><input type="checkbox" checked={showCapacity} onChange={(e) => setShowCapacity(e.target.checked)} /><span className="toggle-icon">%</span><span>Median utilization (% of upper allowance)</span></label>

      </div>

      {!tabData ? <p className="small">Analysis is not available yet.</p> : null}

      {showTravel && tabData && <TravelTimeChart rows={tabData.travelTime} />}


      {showCapacity && tabData && <ScenarioBarChart rows={tabData.scenarioSummary ?? []} metric="medianCapacityUsedPercent" title="Median utilization (% of upper allowance)" unit="%" colorClass="slate" />}

      {showCapacity && tabData && <ScenarioBarChart rows={tabData.scenarioSummary ?? []} metric="medianBaselineAllocationPercent" title="Median allocation (% of baseline)" unit="%" colorClass="slate" />}

      {showPaths && tabData && <ScenarioBarChart rows={tabData.scenarioSummary ?? []} metric="averageMvcEffectivePaths" title="Network weighted average MVC paths" unit="" colorClass="green" />}

      {showPaths && tabData && <ScenarioBarChart rows={tabData.scenarioSummary ?? []} metric="medianStationWeightedPaths" title="Median station weighted average MVC paths" unit="" colorClass="green" />}

      {showStation && tabData && <StationAnalysisChart rows={tabData.stationAnalysis} />}

      {showTravel && <p className="chart-note">More candidate paths may slightly increase travel time because the model permits limited objective trade-offs.</p>}

      {showCapacity && <p className="chart-note">Utilization is measured against the upper allowance for {workspace === "historical" ? "service workload" : "combined territory area"}.</p>}

      {showEntropy && <div className="chart-block">
        <h3>MVC path entropy — all scenarios</h3>
        {(workspace === "historical" ? ["Historical"] : ["RF", "XGB"]).map(variant => <div className="diagnostic-scenario-group" key={variant}>
          <h4>{workspace === "historical" ? "Model 01" : `Model 02 · ${variant}`}</h4>
          <div className="change-table diagnostic-matrix"><table><thead><tr><th>Scenario</th><th>Stations</th><th>Median</th><th>Mean</th><th>Minimum</th></tr></thead>
            <tbody>{(data?.entropy ?? []).filter(r => r.Variant === variant).map(r => <tr key={`${variant}-${r.Scenario}`}><td>{r.Scenario}</td><td>{r.Stations_With_Valid_Entropy}</td><td style={{backgroundColor:`rgba(13,148,136,${.04+r.Median_Normalized_Shannon_Entropy*.15})`}}>{r.Median_Normalized_Shannon_Entropy.toFixed(2)}</td><td style={{backgroundColor:`rgba(13,148,136,${.04+r.Mean_Normalized_Shannon_Entropy*.15})`}}>{r.Mean_Normalized_Shannon_Entropy.toFixed(2)}</td><td style={{backgroundColor:`rgba(13,148,136,${.04+r.Minimum_Normalized_Shannon_Entropy*.15})`}}>{r.Minimum_Normalized_Shannon_Entropy.toFixed(2)}</td></tr>)}</tbody>
          </table></div>
        </div>)}
        <p className="chart-note">Entropy describes the distribution of path counts across assigned MVC grids, including zero-path grids. Higher values indicate a more even distribution, rather than more paths.</p>
      </div>}
      {showCoverage && <div className="chart-block">
        <h3>Weighted travel-time coverage — all scenarios</h3>
        {(workspace === "historical" ? ["Historical"] : ["RF", "XGB"]).flatMap(variant => ["MVC", "Non-MVC"].map(dataset => <CoverageLineChart key={`${variant}-${dataset}`} title={`${workspace === "historical" ? "Model 01" : `Model 02 · ${variant}`} · ${dataset}`} rows={(data?.coverage ?? []).filter(row=>row.Variant===variant && row.Dataset===dataset)} />))}
        <p className="chart-note">Historical demand is weighted by incident severity; ML demand by predicted risk. Each scenario is compared with its corresponding baseline.</p>
      </div>}

      {workspace === "ml" && showTraining && <div className="chart-block">

        <h3>ML training and independent temporal test</h3>



        <div className="change-table"><table><thead><tr><th>Dataset</th><th>Model</th><th>R²</th><th>RMSE</th><th>MAE</th><th>Pearson r</th></tr></thead><tbody>{(data?.testPerformance ?? []).map(r => <tr key={`${r.Dataset}-${r.Model}`}><td>{r.Dataset}</td><td>{r.Model}</td><td>{r.R2.toFixed(2)}</td><td>{r.RMSE.toFixed(2)}</td><td>{r.MAE.toFixed(2)}</td><td>{r["Pearson r"].toFixed(2)}</td></tr>)}</tbody></table></div>

      </div>}

    </div>

  );

}

export function App() {

  const [study, setStudy] = useState<Study | null>(null);

  const [layers, setLayers] = useState<LayerDefinition[]>([]);

  const [layersState, setLayersState] = useState<"loading" | "ready" | "error">("loading");
  const [analysisState, setAnalysisState] = useState<"loading" | "ready" | "error">("loading");
  const [layersAttempt, setLayersAttempt] = useState(0);
  const [analysisAttempt, setAnalysisAttempt] = useState(0);

  const [analysis, setAnalysis] = useState<AnalysisData | null>(null);

  const [visibleLayers, setVisibleLayers] = useState<Record<string, boolean>>({});

  function toggleLayer(layerId: string, checked: boolean) {
    setVisibleLayers(current => {
      const next = { ...current };
      // Overlapping quantitative surfaces would produce misleading blended colors.
      if (checked && isQuantitativeSurface(layerId)) {
        Object.keys(next).filter(isQuantitativeSurface).forEach(id => { next[id] = false; });
      }
      const selectedLayer = layers.find(layer => layer.id === layerId);
      if (checked && isPredictionLayer(layerId)) {
        // Preserve reference outlines/points, but remove colored underlays from the raster.
        layers.filter(hasThematicFill)
          .forEach(layer => { next[layer.id] = false; });
      } else if (checked && selectedLayer && hasThematicFill(selectedLayer)) {
        Object.keys(next).filter(isPredictionLayer).forEach(id => { next[id] = false; });
      }
      next[layerId] = checked;
      return next;
    });
  }

  const [workspace, setWorkspace] = useState<Workspace>("context");

  const [attributeLayerId, setAttributeLayerId] = useState<string | null>(null);

  const [popupContext, setPopupContext] = useState<StationPopupContext | null>(null);
  const [stationRequest, setStationRequest] = useState<{station: string; sequence: number} | null>(null);
  const [comparisonOverlay, setComparisonOverlay] = useState<GeoJsonCollection | null>(null);
  const [manualResult, setManualResult] = useState<ManualAllocationResult | null>(null);

  const [manualVisible, setManualVisible] = useState<Record<ManualVisibleKey, boolean>>({

    mvc: true,

    nonMvc: true,

  });

  const [isRunning, setIsRunning] = useState(false);

  const [manualStage, setManualStage] = useState("");

  const [manualError, setManualError] = useState<string | null>(null);

  const manualAbort = useRef<AbortController | null>(null);

  const [weights, setWeights] = useState(DEFAULT_WEIGHTS);

  const [manualSettings, setManualSettings] = useState(DEFAULT_MANUAL_SETTINGS);

  const bandsValid = [manualSettings.mvcLower, manualSettings.nonMvcLower].every(v => Number.isFinite(v) && v === 0) && [manualSettings.mvcUpper, manualSettings.nonMvcUpper].every(v => Number.isFinite(v) && v >= 1.3 && v <= 2);

  const [mapResetKey, setMapResetKey] = useState(0);

  const initializedWorkspaces = useRef<Set<Workspace>>(new Set(["context"]));

  useEffect(() => {

    if (!API_URL) {

      setStudy(FALLBACK_STUDY);

      return;

    }

    const controller = new AbortController();
    fetch(`${API_URL}/v1/study`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Study request failed");
        return response.json();
      })
      .then((study: Study) => { if (!controller.signal.aborted) setStudy(study); })
      .catch(() => { if (!controller.signal.aborted) setStudy(FALLBACK_STUDY); });
    return () => controller.abort();

  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLayersState("loading");
    fetch(assetUrl("layers/manifest.json"), { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error("Layer request failed"); return response.json(); })
      .then((manifest: { layers: LayerDefinition[] }) => {
        if (!Array.isArray(manifest.layers) || !manifest.layers.length) throw new Error("No layers available");
        const webLayers = manifest.layers.map(layer => ({ ...layer,
          label: isResponseTimeLayer(layer.id) ? `Existing ${responseTimeCategory(layer.id)} response time` : displayLabel(isFreeFlowChangeLayer(layer.id) ? layer.label.replace("MVC free-flow change grids", "MVC travel-time change by grid") : layer.label),
          ...(isResponseTimeLayer(layer.id) ? { opacity: 0.82, lineWidth: 0.5, lineOpacity: 0.2 } : {}),
          groupLabel: layer.groupLabel ? displayLabel(layer.groupLabel) : undefined,
          scenarioTitle: layer.scenarioTitle ? displayLabel(layer.scenarioTitle) : undefined,
          url: /^https?:\/\//.test(layer.url) ? layer.url : assetUrl(layer.url),
        }));
        if (controller.signal.aborted) return;
        setLayers(webLayers);
        setVisibleLayers(openingVisibleLayers(webLayers));
        initializedWorkspaces.current = new Set(["context"]);
        setLayersState("ready");
      })
      .catch(() => { if (!controller.signal.aborted) setLayersState("error"); });
    return () => controller.abort();
  }, [layersAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    setAnalysisState("loading");
    fetch(assetUrl("layers/analysis.json"), { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error("Analysis request failed"); return response.json(); })
      .then((data: AnalysisData) => {
        if (!data?.historical || !data?.ml) throw new Error("Analysis unavailable");
        if (controller.signal.aborted) return;
        setAnalysis(data);
        setAnalysisState("ready");
      })
      .catch(() => { if (!controller.signal.aborted) setAnalysisState("error"); });
    return () => controller.abort();
  }, [analysisAttempt]);

  const weightTotal = weights.mvcTime + weights.mvcPaths + weights.nonMvcTime;

  const weightsValid = useMemo(

    () => [weights.mvcTime, weights.mvcPaths, weights.nonMvcTime].every((value) => value >= 0 && value <= 1) && Math.abs(weightTotal - 1) < 0.0001,

    [weights, weightTotal],

  );

  const attributeLayer = layers.find((layer) => layer.id === attributeLayerId) ?? layers[0] ?? null;

  const workspaceLayers = layers.filter((layer) => layerWorkspace(layer) === workspace).sort((a, b) => layerSortKey(a) - layerSortKey(b));

  const normalWorkspaceLayers = workspaceLayers.filter((layer) => !layer.id.startsWith(allocationLayerPrefix));

  const allocationWorkspaceLayers = workspaceLayers.filter((layer) => layer.id.startsWith(allocationLayerPrefix));

  const existingTravelRow = analysis?.historical.travelTime.find((row) => row.scenario.toLowerCase().includes("existing")) ?? null;

  const manualTravelRows = manualResult ? [...(existingTravelRow ? [existingTravelRow] : []), ...manualResult.travelTime] : [];

  function changeWorkspace(nextWorkspace: Workspace) {

    if (nextWorkspace === workspace) return;
    setStationRequest(null);
    setPopupContext(null);
    setComparisonOverlay(null);
    setWorkspace(nextWorkspace);

    setVisibleLayers((current) => {

      if (initializedWorkspaces.current.has(nextWorkspace)) return current;

      initializedWorkspaces.current.add(nextWorkspace);

      return { ...current, ...defaultVisibleLayers(layers, nextWorkspace) };

    });

    setAttributeLayerId(null);

  }

  function resetCurrentWorkspace() {

    setComparisonOverlay(null);
    setPopupContext(null);
    setStationRequest(null);

    setVisibleLayers(openingVisibleLayers(layers));

    setManualVisible({ mvc: true, nonMvc: true });

    setAttributeLayerId(null);

    setMapResetKey((value) => value + 1);

  }

  async function runManualScenario() {

    if (!study || !weightsValid || !bandsValid) return;

    setManualError(null);

    setManualStage("Loading scenario solver");

    setIsRunning(true);

    const controller = new AbortController();

    manualAbort.current = controller;

    try {

      const { runManualAllocation } = await import("./manualOptimizer");

      if (controller.signal.aborted) return;

      setManualResult(await runManualAllocation(weights, manualSettings, controller.signal, setManualStage));

    } catch (error) {

      setManualError(error instanceof Error ? error.message : "Unexpected scenario error.");

    } finally {

      manualAbort.current = null;

      setIsRunning(false);

    }

  }

  return (

    <main className="app-shell">

      <header>

        <div>

          <p className="eyebrow">Vision Zero Emergency Response Decision-Support Tool</p>

          <h1>{study?.label ?? "Vision Zero Mapper"}</h1>

        </div>

        <span className={`status ${layersState === "error" || analysisState === "error" ? "status-error" : ""}`} role="status">{layersState === "error" || analysisState === "error" ? "Some data could not load" : layersState === "loading" || analysisState === "loading" ? "Loading app data…" : "Ready"}</span>

      </header>

      <nav aria-label="Workspaces">

        {(Object.keys(workspaceCopy) as Workspace[]).map((item) => (

          <button key={item} className={workspace === item ? "active" : ""} onClick={() => changeWorkspace(item)}>

            {workspaceCopy[item].title}

          </button>

        ))}

      </nav>

      <section className={`workspace ${attributeLayerId ? "table-open" : ""}`}>

        <aside className="controls">
          {layersState === "error" && <div className="load-feedback" role="alert"><p>Could not load map layers. Check your connection and try again.</p><button type="button" onClick={() => setLayersAttempt(value => value + 1)}>Retry map layers</button></div>}

          <p className="eyebrow">{workspaceCopy[workspace].title}</p>

          {workspaceCopy[workspace].description && <h2>{workspaceCopy[workspace].description}</h2>}
          {workspace === "context" && <TimeDefinitions />}

          {(workspace === "context" || workspace === "historical" || workspace === "ml") && (

            <div className="layer-list">

              {workspaceLayers.length === 0 ? (

                <p className="small">{layersState === "loading" ? "Loading available map layers…" : layersState === "error" ? "Map layers are unavailable." : "No layers are available in this workspace."}</p>

              ) : (

                <>

                  {groupedLayerRows(normalWorkspaceLayers).map((row) => (

                    row.type === "single" ? (

                      <LayerRow

                        key={row.layer.id}

                        layer={row.layer}

                        checked={visibleLayers[row.layer.id] ?? false}

                        onToggle={(checked) => toggleLayer(row.layer.id, checked)}

                        onTable={() => setAttributeLayerId(row.layer.id)}

                      />

                    ) : (

                      <details className="scenario-group" key={row.title}>

                        <summary>{row.title}</summary>

                        {row.layers.map((layer) => (

                          <LayerRow

                            key={layer.id}

                            layer={layer}

                            checked={visibleLayers[layer.id] ?? false}

                            onToggle={(checked) => toggleLayer(layer.id, checked)}

                            onTable={() => setAttributeLayerId(layer.id)}

                            indented

                          />

                        ))}

                      </details>

                    )

                  ))}

                  {allocationWorkspaceLayers.length > 0 && (

                    <div className="layer-group">

                      <div className="layer-group-title">{allocationGroupTitle(workspace)}</div>

                      {scenarioModelDescription(workspace) && <p className="small scenario-description">{scenarioModelDescription(workspace)}</p>}

                      {allocationScenarioGroups(allocationWorkspaceLayers).map(([scenarioTitle, scenarioLayers]) => (

                        <details className="scenario-group" key={scenarioTitle}>

                          <summary>{scenarioTitle}</summary>

                          {scenarioLayers.map((layer) => (

                            <LayerRow

                              key={layer.id}

                              layer={layer}

                              checked={visibleLayers[layer.id] ?? false}

                              onToggle={(checked) => toggleLayer(layer.id, checked)}

                              onTable={() => setAttributeLayerId(layer.id)}

                              indented

                            />

                          ))}

                        </details>

                      ))}

                    </div>

                  )}

                </>

              )}

            </div>

          )}

          {workspace === "manual" && (

            <>

              <p className="small">Choose weights from 0 to 1 that add up to 1.00.</p>
              <label>MVC travel-time weight <input type="number" min="0" max="1" step="0.05" value={weights.mvcTime} onChange={(e) => setWeights({ ...weights, mvcTime: Math.min(1, Math.max(0, Number(e.target.value))) })} /></label>

              <label>MVC path-accessibility weight <input type="number" min="0" max="1" step="0.05" value={weights.mvcPaths} onChange={(e) => setWeights({ ...weights, mvcPaths: Math.min(1, Math.max(0, Number(e.target.value))) })} /></label>

              <label>Non-MVC travel-time weight <input type="number" min="0" max="1" step="0.05" value={weights.nonMvcTime} onChange={(e) => setWeights({ ...weights, nonMvcTime: Math.min(1, Math.max(0, Number(e.target.value))) })} /></label>

              <p className={`weight-total ${weightsValid ? "valid" : "warning"}`} role="status">Total weight: {weightTotal.toFixed(2)} / 1.00</p>
              <button type="button" className="restore-defaults" disabled={isRunning} onClick={() => { setWeights({ ...DEFAULT_WEIGHTS }); setManualSettings({ ...DEFAULT_MANUAL_SETTINGS }); setManualError(null); }}>Restore defaults</button>
              <p className="small">Upper workload limits: 130–200% of historical baseline; no lower bound. Assignments must be within five minutes of the fastest station.</p>

              {([

                ["MVC upper limit (%)", "mvcUpper", 130, 200],

                ["Non-MVC upper limit (%)", "nonMvcUpper", 130, 200],

              ] as const).map(([label, key, min, max]) => <label key={key}>{label}<input type="number" min={min} max={max} step="1" value={Math.round(manualSettings[key]*100)} onChange={e => setManualSettings({ ...manualSettings, [key]: Number(e.target.value)/100 })} /></label>)}

              <label>Maximum candidate paths<select value={manualSettings.maxPaths} onChange={e => setManualSettings({ ...manualSettings, maxPaths: Number(e.target.value) as 250 | 500 })}><option value="250">250</option><option value="500">500</option></select></label>

              {!bandsValid && <p className="small warning">Upper limits must be 130 to 200%.</p>}

              {!weightsValid && <p className="small warning">Weights must each be between 0 and 1 and sum to 1.00. Current total: {weightTotal.toFixed(2)}</p>}

              <div className="manual-layer-toggles" aria-label="Manual allocation layers">

                <label className="manual-layer-toggle"><input type="checkbox" checked={manualVisible.mvc} onChange={(e) => setManualVisible({ ...manualVisible, mvc: e.target.checked })} /><span>MVC allocation</span></label>

                <label className="manual-layer-toggle"><input type="checkbox" checked={manualVisible.nonMvc} onChange={(e) => setManualVisible({ ...manualVisible, nonMvc: e.target.checked })} /><span>Non-MVC allocation</span></label>

              </div>

              <button className="run" disabled={!study || !weightsValid || !bandsValid || isRunning} onClick={runManualScenario}>

                {isRunning ? <span className="running-label"><span className="spinner" aria-hidden="true" />{manualStage || "Starting allocation"}...</span> : "Run weighted scenario"}

              </button>

              {isRunning && <button className="run" type="button" onClick={() => manualAbort.current?.abort()}>Cancel run</button>}

              {manualError && <p className="small warning" role="alert">{manualError}</p>}

              <p className="small">Explore an approximate allocation using your weights and workload limits.</p>

            </>

          )}

        </aside>

        <MapPanel popupContext={workspace === "context" ? null : popupContext} stationRequest={stationRequest} comparisonOverlay={workspace === "context" ? null : comparisonOverlay} study={study} layers={layers} visibleLayers={visibleLayers} workspace={workspace} manualResult={workspace === "manual" ? manualResult : null} manualVisible={manualVisible} resetKey={mapResetKey} onReset={resetCurrentWorkspace} />

        <AttributeTable layer={attributeLayer} isOpen={attributeLayerId !== null} onClose={() => setAttributeLayerId(null)} />

        <aside className="results">

          {workspace === "manual" && !manualResult && <p className="small" role="status">{isRunning ? "Running optimizer… Results will appear here when ready." : "Click “Run weighted scenario” on the left to show results here."}</p>}

          {analysisState === "loading" && <p className="small" role="status">Loading analysis…</p>}
          {analysisState === "error" && <div className="load-feedback" role="alert"><p>Could not load analysis data. Check your connection and try again.</p><button type="button" onClick={() => setAnalysisAttempt(value => value + 1)}>Retry analysis</button></div>}
          {workspace === "context" ? (
            analysisState === "ready" && <AnalysisPanel workspace={workspace} data={analysis} manualRows={manualTravelRows} manualResult={manualResult} />
          ) : <div key={workspace}>
            <details className="results-section">
              <summary className="results-section-heading">
                <span className="analysis-icon" aria-hidden="true">A</span>
                <span><span className="eyebrow">Analysis of Results</span><span className="results-section-title">{workspace === "historical" ? "Historical scenario metrics" : workspace === "ml" ? "ML scenario metrics" : "User-defined scenario results"}</span></span>
              </summary>
              <div className="results-section-body">
                {(analysisState === "ready" || workspace === "manual") && <AnalysisPanel workspace={workspace} data={analysis} manualRows={manualTravelRows} manualResult={manualResult} />}
              </div>
            </details>
            <details className="results-section">
              <summary className="results-section-heading">
                <span className="analysis-icon" aria-hidden="true">S</span>
                <span className="results-section-title">Compare station territories</span>
              </summary>
              <div className="results-section-body"><ScenarioComparison key={mapResetKey} onPopupContext={setPopupContext} onStationSelect={station => setStationRequest(previous => ({station, sequence: (previous?.sequence ?? 0) + 1}))} workspace={workspace} manual={manualResult} onOverlay={setComparisonOverlay} /></div>
            </details>
          </div>}

        </aside>

      </section>

    </main>

  );

}

