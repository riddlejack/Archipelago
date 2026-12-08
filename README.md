# Archipelago

A WebGPU/WebGL2 real-terrain world engine built with Three.js and TSL, plus the survey pipeline and coding-agent skill for turning real locations into full-detail interactive 3D islands.

Every island in this repository is built from national LiDAR/DEM elevation, OpenStreetMap footprints, historical weather, exact astronomical sun angles, multi-scale PBR rock and ground shaders, real-time shallow-water ocean physics, dynamic wind-swaying regional flora, and wildlife or crowd touches. None of my personal photographs are in this repo; all six finished 3D worlds run locally at full production quality.

[Six finished islands](#six-finished-islands) · [Run all six locally](#run-all-six-islands-locally) · [Build your own with an agent](#build-your-own-full-detail-island-with-a-coding-agent) · [Engine architecture](#engine-architecture) · [Sources and license](#sources-and-license)


> **Commit history:** `main` is kept squashed for fast cloning; the full 2,678-commit scrubbed development history lives on the [`history`](../../tree/history) branch.

## Six finished islands

Captured live from the WebGPU engine (`npm run islands`):

| | |
| :---: | :---: |
| ![Twelve Apostles, Australia — Geoscience Australia LiDAR cliffs, real-time Stelling-Duinmeijer shallow-water surf and breaking foam](docs/screenshots/australia.jpg)<br/>**Australia (Twelve Apostles)** · 5 m LiDAR cliffs, real-time shallow-water surf, breaking foam lace, coastal heath, gulls | ![St. Peter's Square, Vatican — OSM plan, Letarouilly dome surveys, travertine colonnade, dusk light, crowd](docs/screenshots/vatican.jpg)<br/>**Vatican (St. Peter's Square)** · OSM plan + architectural surveys, Bernini colonnade, obelisk, animated crowd & palms |
| ![Cap de Formentor, Mallorca — IGN 5 m DEM limestone cliffs, Ma-2210 road, lighthouse, Aleppo pines, Mediterranean ocean](docs/screenshots/mallorca.jpg)<br/>**Mallorca (Cap de Formentor)** · IGN 5 m DEM limestone cliffs, winding Ma-2210 road, lighthouse, Aleppo pines, ocean | ![Hallstatt, Austria — BEV 1 m ALS LiDAR terrain and roofs, forest canopy, Hallstätter See, dawn light](docs/screenshots/hallstatt.jpg)<br/>**Hallstatt, Austria** · BEV 1 m ALS DTM + DSM (surveyed roof shapes & tree heights), Alpine village, dawn shadow line |
| ![Abisko, Sweden — Arctic night, geomagnetic aurora borealis, cracked frozen lake ice, husky sled team](docs/screenshots/abisko.jpg)<br/>**Abisko, Sweden** · Real geomagnetic Kp aurora borealis, clickable cracking lake ice, birch woods, husky sled team | ![Grand Teton, Wyoming — USGS DEM peaks, wind-swept sagebrush, wildflowers, conifers, elk & riders](docs/screenshots/wyoming.jpg)<br/>**Wyoming (Grand Teton)** · USGS DEM range, instanced wind-swept sagebrush & conifers, elk, horseback riders |

## Run all six islands locally

Requires **Node.js 22+**.

```bash
cd site
npm install
npm run islands:restore   # downloads & checksum-verifies baked terrain + CC0 PBR textures (~99 MB)
npm run islands
```

Open **http://localhost:4321/viewer.html** and use the top-right switcher to orbit, zoom, and interact with all six finished worlds at full detail (click the ice in Abisko to crack it and send the sled team, click the sea in Australia for waves, or click St. Peter's Square for wind gusts).

## Build your own full-detail island with a coding agent

[`skills/photo-to-island/SKILL.md`](skills/photo-to-island/SKILL.md) is an end-to-end skill for Claude Code, Codex, and Antigravity. Instead of stopping at a bare elevation mesh, it guides an agent to build a Mallorca- or Hallstatt-grade world from openly licensed sources:

- **Location, sun, and historical atmosphere:** reads EXIF GPS/UTC/bearing (or anchors from map landmarks), pulls exact historical weather & wind from Open-Meteo Archive, swell from Open-Meteo Marine, and geomagnetic Kp from GFZ Potsdam, then places the real astronomical sun (`site/src/islands/sun.ts`).
- **Highest-resolution national LiDAR & OSM vectors:** prefers open 1–5 m national LiDAR (USGS 3DEP, BEV Austria DTM+DSM, IGN Spain, Geoscience Australia, DEFRA, swissALTI3D) plus Overpass building footprints, roads, and coastlines (`pipeline/island_heights.py`, `pipeline/island_high_places_town.py`), with a zero-API-key global fallback (`starter/make_island.py`) for fast prototyping.
- **Openly licensed field research & regional ecology:** pulls Wikimedia Commons and Mapillary photos to read rock strata, cliff color, sand grain, and local architecture; queries iNaturalist and GBIF around the coordinate for the actual trees, scrub, grasses, and wildlife of that region and season; fetches matched CC0 2K PBR textures from Poly Haven (`pipeline/island_textures.py`).
- **Full engine composition:** wires multi-scale triplanar TSL rock/ground shaders (`ground.ts`), real-time shallow-water ocean physics & breaking foam (`water/`), wind-swaying instanced regional plants with ground shade pools (`kit/plants/`), extruded architecture, and wildlife/crowd touches (`touches/`).
- **Camera-vantage alignment & headless WebGPU QA:** solves camera `(east, north, height, yaw, pitch, fov)` against DEM ridgelines (`pipeline/australia_vantage/`, `pipeline/holy_cities_vantage/`), captures headless screenshots across 5+ angles (`tools/page-checks/`), and fixes seams, tiling, NaN pixels, or post-reveal shader compiles before sign-off.

## Engine architecture

- **Renderer & continuous LOD (`site/src/islands/`):** Three.js `WebGPURenderer` + TSL with automatic WebGL2 fallback (`renderer.ts`), zero-pop CDLOD terrain patches (`cdlod.ts`), lean cut-slab skirts and plinth (`slab.ts`), and a live frame-budget governor (`governor.ts`) that steps render scale before dropping frames.
- **Ground & rock materials (`ground.ts`, `rock-detail.ts`):** multi-scale triplanar PBR layering with `fwidth` frequency filtering to prevent tiling and moire, slope/altitude/cavity masks, sedimentary bedding, and wet shoreline bands.
- **Real-time shallow water (`water/`):** Stelling–Duinmeijer (2003) staggered conservative shallow-water wave solver (`solver.ts`), Bruneton / Cox–Munk wind-ripple Fresnel surface (`surface.ts`), depth absorption, and semi-Lagrangian shore foam (`foam.ts`, `lace.ts`).
- **Dynamic flora & living touches (`kit/plants/`, `touches/`):** wind-swaying instanced vegetation seated on `ctx.groundHeight(xz)` with projected canopy shade pools, plus animated gulls, sled dogs, elk, riders, ferries, and crowds.
- **Survey pipeline & headless checks (`pipeline/`, `tools/page-checks/`):** Python LiDAR/DEM/OSM/texture bakers, camera-vantage ridgeline solvers, and automated WebGPU screenshot and shader-compile verification.

## What is in this repo (and what is not)

- **Included in Git:** the full WebGPU island engine (`site/src/islands/`), all six island implementations, the standalone 6-island viewer (`site/viewer.html`), the `skills/photo-to-island/` agent skill, the `pipeline/` survey tools, the `starter/make_island.py` global DEM quick-prototyper, and `tools/`. The full scrubbed development history since September 29, 2026 lives on the `history` branch.
- **Included via `npm run islands:restore` (`islands-v1` release):** the 100 gitignored baked heightfields, geometry meshes, and CC0 Poly Haven PBR textures (~99 MB) needed to run all six finished islands at full quality.
- **Not included:** my personal photographs (they live on the website, never in Git), pre-rendered fallback videos, and personal likeness meshes.

## Sources and license

Every third-party dataset, national LiDAR survey, architectural reference, and CC0 texture is credited in [`site/src/islands/SOURCES.md`](site/src/islands/SOURCES.md).

Code in this repository is MIT licensed ([LICENSE](LICENSE)). Third-party datasets, maps, and textures remain under their respective licenses.
