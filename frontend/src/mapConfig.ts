import type maplibregl from "maplibre-gl";

export const MAP_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    openstreetmap: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
    },
    openmaptiles: {
      type: "vector",
      url: "https://tiles.openfreemap.org/planet",
      attribution: '<a href="https://openfreemap.org">OpenFreeMap</a>',
    },
  },
  layers: [{ id: "openstreetmap", type: "raster", source: "openstreetmap" }],
};
export const BUILDING_3D_LAYER_ID = "openfreemap-3d-buildings";
export const BUILDING_3D_MIN_ZOOM = 14;
export const allocationLayerPrefix = "allocation_";
export const manualAllocationSourceIds = {
  mvc: "manual-allocation-mvc-area",
  nonMvc: "manual-allocation-non-mvc-area",
} as const;
