# Vision Zero frontend

React, TypeScript, Vite and MapLibre power four workspaces: City context, Historical Allocation, Proactive Allocation and User-Defined Weights Allocation. Included assets support local use without a backend; the approximate manual solver runs in the browser.

From this directory, use `npm ci`, then `npm run dev`. Run `npm test` for comparison and solver checks, and `npm run build` for TypeScript validation and a production build. See the [repository README](../README.md) for requirements and deployment.

## Code layout

- `src/App.tsx`: workspace state, map lifecycle and allocation controls.
- `src/components/`: attribute table, analysis charts and station comparisons.
- `src/mapConfig.ts` and `src/mapPopups.ts`: basemap configuration and popup rendering.
- `src/comparison.ts`: service-area intersections and weighted travel summaries.
- `src/manualOptimizer.ts`: manual allocation constraints and solver orchestration.
- `src/types.ts`, `src/formatting.ts` and `src/styles.css`: shared types, display helpers and styling.
- `public/layers/`: prepared map layers, scenario metrics and solver inputs.

`VITE_API_URL` optionally supplies study metadata from `/v1/study`; otherwise the app uses its built-in study settings. Vite's base URL keeps bundled asset paths compatible with GitHub Pages.
