---
name: photo-to-island
description: Turn any real location or photograph into a full-detail WebGPU/WebGL2 3D world on the Archipelago engine — sourcing national LiDAR DEMs, openly licensed reference photos, regional flora and fauna, multi-scale PBR ground shaders, real-time shallow-water ocean physics, dynamic wind-swaying vegetation, OSM architecture, wildlife/figures, and camera-vantage ridgeline alignment. Use when building a new island from coordinates or a photo, upgrading a starter slab to Mallorca/Hallstatt/Vatican detail, or verifying frame budgets headlessly.
---

Build a full-detail Archipelago world grounded in real survey elevation, openly licensed field references, regional ecology, actual sun angle, and historical weather. The target bar is the six finished worlds in this repository (`sand-to-sea` Mallorca, `high-places` Hallstatt, `holy-cities` Vatican, `australia` Twelve Apostles, `abisko` Lapland, `wyoming` Tetons) — not a bare clay heightfield.

Read the engine manual at the top of `site/src/islands/types.ts` before writing island code.

## Stage 1 — Ground the place, sun, and historical atmosphere

1. **Read capture metadata:** extract GPS coordinates, UTC instant, compass bearing, and focal length from EXIF:
   ```bash
   exiftool -n -GPSLatitude -GPSLongitude -GPSImgDirection -DateTimeOriginal -OffsetTimeOriginal -FocalLengthIn35mmFormat <photo>
   ```
   When EXIF lacks GPS or bearing, anchor the spot from named landmarks on OpenStreetMap or a national elevation viewer and record `(lat, lon, utc, bearing)` explicitly.
2. **Fetch exact historical conditions (zero API key):**
   - Hourly temperature, cloud cover, wind speed, and wind bearing from the **Open-Meteo Archive API** (ERA5/IFS reanalysis) for that exact UTC hour.
   - For coastal sites, fetch swell height, period, direction, and sea level from the **Open-Meteo Marine API** (see `site/src/islands/australia/water.ts`).
   - For polar night scenes, fetch planetary geomagnetic Kp from **GFZ Potsdam** to drive the aurora shader (see `site/src/islands/abisko/`).
3. **Compute sun position:** pass `(lat, lon, utc)` into `sunPosition()` (`site/src/islands/sun.ts`) so shadows and directional warmth match the real hour.

**Done when:** `(lat, lon, utc, bearing)` and the historical weather/marine record are saved in the island's config.

## Stage 2 — Source highest-resolution LiDAR/DEM, bathymetry, and OSM vectors

Do not stop at coarse 30 m global DEMs when open national LiDAR exists. Follow this resolution ladder:

1. **National 1–5 m LiDAR / ALS surveys (preferred):**
   - **USA:** USGS 3DEP 1 m DEM (`tnmaccess.nationalmap.gov` / AWS `prd-tnm`)
   - **Austria:** BEV ALS 1 m DTM + DSM (`data.bev.gv.at/download/ALS/` — `DSM - DTM` directly gives every tree's height and every roof's shape; reference: `pipeline/island_high_places.py`)
   - **Spain:** IGN MDT02 / MDT05 2–5 m WCS (`servicios.idee.es/wcs-inspire/mdt`; reference: `pipeline/island_sand_to_sea.py`)
   - **Australia:** Geoscience Australia 5 m / 1 m LiDAR WCS (`DEM_LiDAR_5m_2025`; reference: `pipeline/island_heights.py`)
   - **UK / France / Switzerland / Sweden / Japan:** DEFRA LiDAR, IGN RGE ALTI, swissALTI3D, Lantmäteriet, GSI
2. **Global fallback (fast prototype or remote regions):** Copernicus GLO-30 (30 m) or AWS Open Data Mapzen/Terrarium (`starter/make_island.py`).
3. **Bathymetry & sculpted cliffs:** where a DEM codes open water as `0`, model realistic seabed falloff from shore distance (`pipeline/island_heights.py`) and use `--sculpt cliffs` when a 5 m grid slumps vertical sea cliffs or stacks.
4. **OpenStreetMap vectors via Overpass API:** pull building footprints, roof tags, roads, paths, lighthouses, piers, and coastlines (reference queries: `site/src/islands/holy-cities/data/query.overpassql`, `pipeline/island_high_places_town.py`).
5. **Bake heightfield + horizon sky-visibility:** output `heights.bin` (`width * height` little-endian `uint16`, row `0` = far edge `-z` facing `up_bearing_deg`, col `0` = left `-x`) and `heights.json` (`width`, `height`, `size_m`, `min_m`, `max_m`, `sea_level_m`, `up_bearing_deg`, `centre`), plus an 8-bearing horizon visibility raster (`pipeline/island_heights.py`) for valley/cliff ambient occlusion.

**Done when:** `heights.bin` + `heights.json` preserve the real cliff/ridge profile without border clipping and OSM footprints align cleanly in local metres.

## Stage 3 — Field research from openly licensed photos and regional ecology

Turn raw elevation into a recognizable place by researching what actually grows, stands, and moves there — using **openly licensed** sources only (never copy copyrighted photos into the repo):

1. **Pull openly licensed ground & aerial photos:** search **Wikimedia Commons** (by coordinates `geosearch` or landmark name) and **Mapillary** street-level views to inspect:
   - **Geology & rock strata:** rock type (limestone, granite, sandstone, basalt), bedding angle, fissure spacing, wet tidal band, and cliff weathering color.
   - **Ground cover & palette:** sand/pebble grain, soil color, dry vs lush grass, snowline, and moss/lichen transitions.
   - **Built environment:** roof pitch and tile colors, wall masonry/timber, road guardrails, stone walls, lighthouses, docks, or railings.
2. **Identify real regional flora & fauna:**
   - Query **iNaturalist API** (`api.inaturalist.org/v1/observations/species_counts?lat=<lat>&lng=<lon>&radius=5&month=<m>&iconic_taxa=Plantae`) and **GBIF** for the top observed trees, shrubs, grasses, wildflowers, birds, and mammals at that coordinate and season.
   - Map ecological zones to altitude, slope, aspect, and distance-to-water masks (e.g., coastal scrub/heath on windward clifftops, Aleppo pines on Mediterranean limestone ledges, spruce/beech belts on Alpine slopes, sagebrush flats with cottonwoods along river bends).
3. **Fetch CC0 PBR texture sets:** download matched 2K PBR maps (`diff`, `nor`, `arm`) from **Poly Haven** via `pipeline/island_textures.py` into `site/public/_islands/_textures/` (with `.p3.webp` level-3 previews for instant first-frame load) and tint them to match the researched palette. Record every third-party source and license in `site/src/islands/SOURCES.md`.

**Done when:** you have a written surface/ecology spec listing rock layers, ground PBR sets, dominant plant species by slope/elevation zone, key architectural landmarks, and regional wildlife/life.

## Stage 4 — Build the full production island on the Archipelago engine

Create `site/src/islands/<slug>/def.ts` implementing `IslandDef` (`site/src/islands/types.ts`) and compose the engine's production subsystems:

1. **Multi-scale PBR ground & stratified cliffs (`ground.ts`, `rock-detail.ts`):**
   - Supply `def.surface` (`GroundSpec`) with bottom-up layers blended by elevation, slope, cavity, and noise.
   - Use two tiling scales (`tile`, `tile * coarse`) plus close-up detail, fading fine procedural frequencies with `fwidth` so orbiting never moires or tiles.
   - Assign shared TSL nodes to `toVar()` before branching inside `If`.
   - References: `site/src/islands/sand-to-sea/cape-ground.ts` (limestone cliff + scrub), `site/src/islands/australia/cliff/material.ts` (layered sedimentary sea cliffs + wet band), `site/src/islands/wyoming/valley.ts`.
2. **3D ocean, surf, or alpine lake (`site/src/islands/water/`):**
   - Wire `def.water` to activate the real-time **Stelling–Duinmeijer (2003) staggered shallow-water wave solver** (`water/solver.ts`), **Bruneton / Cox–Munk** wind-ripple Fresnel surface (`water/surface.ts`), depth-based turquoise/cobalt absorption, and **semi-Lagrangian breaking foam & lace** (`water/foam.ts`, `water/lace.ts`).
   - Drive swell and wind direction from the Stage 1 Open-Meteo marine/weather record.
   - References: `site/src/islands/australia/water.ts` (ocean surf around sea stacks), `site/src/islands/sand-to-sea/` (Mediterranean cove), `site/src/islands/high-places/` (reflective Alpine lake).
3. **Dynamic region-matched flora (`site/src/islands/kit/plants/`):**
   - Seat instanced trees, shrubs, grasses, and wildflowers directly on `ctx.groundHeight(xz)` (so they match CDLOD patches with zero floating), add vertex wind sway driven by wind bearing, and project canopy shade pools onto the ground (`kit/plants/ground-shade.ts`).
   - Use LOD tiers and register hidden/LOD batches with `forCompile()` so shaders precompile before reveal.
   - References: `site/src/islands/sand-to-sea/cape-trees.ts`, `site/src/islands/wyoming/sage/`, `site/src/islands/wyoming/trees/`, `site/src/islands/high-places/tree-sheets.ts`, `site/src/islands/holy-cities/plants.ts`.
4. **Architecture, landmarks & living touches:**
   - Extrude OSM footprints fitted to DSM roof heights (`site/src/islands/high-places/town-material.ts`) and build hero structures from survey/published dimensions (`site/src/islands/sand-to-sea/lighthouse.ts`, `site/src/islands/holy-cities/`).
   - Add regional wildlife, watercraft, crowds, or clickable physics touches: wheeling coastal gulls (`touches/gulls.ts`), animated sled dogs & cracking lake ice (`abisko/dogs-gait.ts`, `abisko/crack.ts`), grazing elk & riders (`wyoming/elk.ts`, `wyoming/riders.ts`), lake ferry (`high-places/ferry.ts`), or crowd & wind gusts (`holy-cities/figures.ts`).
5. **Atmosphere, shadows & spatial audio (`sky.ts`, `light.ts`, `site/src/sound/`):**
   - Configure `def.sky`, `def.light` (9-tap tent PCF shadows, ACES or Khronos PBR Neutral tone mapping), optional mist/aurora (`high-places/mist.ts`, `abisko/`), and ambient wind/surf sound cues (`site/src/sound/scenes/islands.ts`).
   - Register the island in `site/src/islands/page/load.ts` and `site/src/islands/viewer-app.ts`.

**Done when:** all assets load via `ctx.hold(...)` inside `build()` (zero post-reveal pop-in), `ClippingGroup` clips geometry cleanly at the slab edges, and the island renders end-to-end on WebGPU and WebGL2.

## Stage 5 — Camera-vantage matching and headless visual QA

1. **Match the photograph vantage (when built from a photo):** project DEM ridgelines and landmarks from candidate `(east, north, height, yaw, pitch, fov)` poses against the photo's skyline silhouette until the horizon locks (reference solvers: `pipeline/australia_vantage/`, `pipeline/holy_cities_vantage/`).
2. **Capture and visually inspect headless WebGPU frames:**
   - Run `cd site && npm run islands` and capture `1600x900` headless WebGPU screenshots (via `tools/page-checks/cdp.mjs`) from at least 5 angles: hero 3/4 orbit, opposite corner, low waterline/surf angle, steep cliff/foliage closeup, and matched photo vantage.
   - Inspect every rendered PNG directly — never sign off from logs alone.
3. **Fix visual and performance faults before finishing:**
   - **Visual:** floating trees/buildings, cracked slab skirts, visible texture tiling or moire, black NaN pixels on sheer cliffs, dark seams at waterlines, washed-out or overly dark shadows.
   - **Performance:** verify `info().tier === 0`, zero console errors, zero 404s, and zero post-reveal shader pipeline compiles (`tools/page-checks/compiles.mjs`), and verify `npm run build:viewer` passes cleanly.

## Non-negotiable rules
- **Zero private photos or recognizable people in Git:** never commit personal photographs, copyrighted reference photos, or recognizable human likenesses. Commit only terrain heightfields, procedural parameters, survey vectors, and CC0/open-licensed textures.
- **Honest provenance:** log every dataset, license, and modelled stand-in (e.g., synthetic seabed where bathymetry is unavailable) in `site/src/islands/SOURCES.md`.
