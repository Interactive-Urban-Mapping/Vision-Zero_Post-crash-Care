# Vision Zero Post-crash Care Webmap

This interactive tool was developed for the study **“A Decision-Intelligence Framework for Resilient Emergency Response to Motor Vehicle Collisions within Vision Zero Post-Crash Care.”** It supports the exploration of fire service allocation in Toronto, considering both motor vehicle collisions (MVCs) and Non-MVC responsibilities. [Launch the Vision Zero Post-crash Care webmap](https://interactive-urban-mapping.github.io/Vision-Zero_Post-crash-Care/).

Users can inspect existing incident and response conditions, compare historical and machine-learning-informed allocation scenarios, and examine travel time, capacity utilization, multi-path accessibility, weighted travel-time coverage, and MVC path entropy. A browser-based manual solver also supports exploratory allocation using user-selected objective weights and upper workload limits; its results are approximate.

![Vision Zero tool showing Toronto incident locations and city context statistics](docs/images/vision-zero-app.png)

*City context workspace showing MVC incidents, fire stations, and existing travel and response time statistics.*

## How it works

Choose an incident type and an allocation scenario to display its map layers. Use the scenario analysis controls to compare station workloads, travel times, accessibility, and coverage. The manual solver lets you adjust objective weights and workload limits to explore alternative allocations.

Station comparisons show territory and average free-flow travel-time changes against existing service areas, with CSV and GeoJSON exports. The optional 3D view uses a muted basemap and shows buildings from zoom 14.

The app runs in the browser using React and MapLibre. It loads the included map layers and analysis inputs; the manual allocation solver also runs in the browser.

## Repository contents

- `frontend/src`: app interface, map controls, charts, and manual solver.
- `frontend/public/layers`: map layers, scenario results, and solver inputs.
- `docs`: supporting documentation and images.
- `data/Original Data`: source-data reference.
- `.github/workflows`: GitHub Pages build and deployment workflow.

## Run locally

Requirements: Node.js 24 or newer and npm. When cloning the repository, install Git LFS and run `git lfs pull` from the repository root to download the map assets.

```powershell
cd frontend
npm ci
npm run dev
```

Open the local address printed by Vite. The browser-ready layers are included under `frontend/public/layers`, so no data-preparation step is required.

Run `npm test` from `frontend` to check service-area comparisons and manual allocation constraints.

## Build for deployment

```powershell
cd frontend
npm ci
npm run build
```

The website is deployed automatically from the `main` branch through GitHub Pages. The production website is generated in `frontend/dist`. The GitHub Actions workflow publishes that directory.

## Data attribution

Contains information licensed under the [Open Government Licence - Toronto](https://open.toronto.ca/open-data-licence/).

- [City of Toronto Open Data Portal](https://open.toronto.ca/)
- [City of Toronto Vision Zero](https://www.toronto.ca/services-payments/streets-parking-transportation/road-safety/vision-zero/safety-measures-and-mapping/)

The source data were cleaned, aggregated, transformed, and used to produce derived analytical layers and model outputs. The City of Toronto does not endorse this project or its results. See `DATA_LICENSE.md` for the full data notice.

## Licence

The project software is available under the [MIT License](LICENSE). Data and third-party materials remain subject to the terms described in `DATA_LICENSE.md`.

