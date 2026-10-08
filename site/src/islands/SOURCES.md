# Islands: sources and licences

Every third-party source the island engine and the islands use, with its licence. The page's colophon is written from this file. The core keeps this head (the engine, Australia); each island's thread appends its own section at the end with `cat >>`, and nothing above another thread's section is rewritten.

## Engine (`site/src/islands/*.ts`)

| Source | What is used | Where | Licence |
| --- | --- | --- | --- |
| [three.js](https://github.com/mrdoob/three.js) r186 (npm `three@0.186.1`) | The renderer (`WebGPURenderer` on its WebGPU and WebGL2 backends), node materials and TSL, lights and shadow maps, `RenderPipeline` | imported as `three/webgpu` and `three/tsl` throughout | MIT, © 2010 to 2026 three.js authors |
| three.js r186, `examples/jsm/tsl/display/FXAANode.js` | The FXAA pass, only behind `?aa=fxaa` (kept to measure against MSAA) | `renderer.ts` | MIT, © three.js authors |
| three.js r186, `src/nodes/display/ToneMappingFunctions.js` (`acesFilmicToneMapping`; its fit comes from Stephen Hill's `ltc_code`) | The curve's matrices and constants, copied into plain arithmetic so the void and the plinth can be drawn to come out at fixed colours after tone mapping | `renderer.ts` (`aces`) | MIT |
| [@types/three](https://github.com/three-types/three-ts-types) 0.186.0 | Type declarations (development only, not shipped) | `site/package.json` | MIT |

Written here, nothing ported:

- `governor.ts` is a port of this repository's own room governor (`site/src/components/room/governor.ts`), not of third-party code.
- `sun.ts` implements the low-precision solar position formulae published in the Astronomical Almanac (mean longitude and anomaly, ecliptic longitude, obliquity, sidereal time). Formulae, no code.
- `light.ts`: the shadow filter (a nine-tap tent of hardware comparisons with receiver-plane depth bias, the method described by Isidoro, "Shadow Mapping: GPU-based Tips and Techniques", GDC 2006). Method, no code.
- `camera.ts`, `slab.ts`, `heightfield.ts`, `engine.ts`, `renderer.ts` (apart from the row above): written for this site.

## Australia (`site/src/islands/australia/`)

| Source | What is used | Where | Licence |
| --- | --- | --- | --- |
| Geoscience Australia, *Digital Elevation Model (DEM) of Australia derived from LiDAR, 5 metre grid* (WCS `DEM_LiDAR_5m_2025`, fetched 2026-10-08) | The ground: a 900 x 600 m cut of the Twelve Apostles coast, resampled to 2 m and turned to the cliff line by `pipeline/island_heights.py` | `heights.bin`, `heights.json` (which carries the URL, the hash and the notice) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode). Notice: © Commonwealth of Australia (Geoscience Australia) 2025 |

Not measured, and said so in `heights.json` (`stand_ins`): the seabed is drawn (the source codes the sea as zero), and the ground is lightly smoothed.

## Looked at, nothing taken

- Marco Perego's Three.js island in a void: the look Jack asked to emulate. No code or asset of his is in the engine. He is credited once in the page's colophon, as the plan says (`docs/photography-run/islands/ISLANDS.md`, section 1).

## Sand to sea (appended by the island's thread, October 7, 2026)

- **Cap de Formentor, ground.** Instituto Geográfico Nacional (Spain), Modelo Digital del Terreno MDT05, 5 m, through the INSPIRE WCS `https://servicios.idee.es/wcs-inspire/mdt` (coverage `Elevacion4258_5`, latitude 39.946 to 39.972, longitude 3.186 to 3.226). Licence CC BY 4.0, "MDT05 2015 CC-BY 4.0 scne.es". Fetched October 7, 2026. Whole metres, dequantised by the bake; the seabed is not in it and is drawn from distance to the coast (modelled, a stand-in nobody can check).
- **Cap de Formentor, road, buildings, coast, the light's character.** OpenStreetMap through Overpass, map as of 2026-10-08T03:11Z. Licence ODbL, © OpenStreetMap contributors. The lighthouse (node 274070169: Fl(4) W 20 s, focal plane 210 m, light list E 0296), the keeper's house footprint (way 247384225), the road Ma-2210 (ways 542897725, 305901481, 1341946140).
- **The lighthouse's proportions.** Measured on Jack's own two frames from the hill (the long exposure and the tripod frame) against OSM's 20.0 m front; nothing copied from any other picture.
- **Wind at the dunes.** Open-Meteo historical weather API (ERA5 reanalysis, modelled) at 30.24 N, 5.60 W, 3 April 2025, 16:00 GMT; CC BY 4.0; contains modified Copernicus Climate Change Service information. The room's own record (`site/src/pages/photography/sand-to-sea/_sand-wind.json`).
- **Wind at Formentor.** The same service at 39.9592 N, 3.2093 E, 6 April 2025, 19:00 UTC (the room's `_records.ts`).
- **The dunes and the greening middle** are composed, not surveyed: drawn by `pipeline/island_sand_to_sea.py` from the wind's bearing and the angle of repose. The ripple tile is grown by `pipeline/island_sand_to_sea_ripples.py` (an anisotropic Swift-Hohenberg equation); no photograph is read.
- **Sun positions** are computed (NOAA's solar position formulas) for the records' instants.

## High places (appended by the island's thread, October 7, 2026)

- **The bowl's ground and everything standing on it.** BEV (Bundesamt für Eich- und Vermessungswesen), ALS DTM and ALS DSM Höhenraster 1 m, Stichtag 15.09.2025, tiles `ALS_DTM/ALS_DSM_CRS3035RES50000mN2700000E4550000` and `…E4600000` from `https://data.bev.gv.at/download/ALS/`. Licence CC BY 4.0, © BEV 2025. Four windows read by HTTP range on October 7, 2026 (143 MB, `pipeline/terrain_cache/source/hallstatt-als/`, with a manifest of URLs and hashes): 4 x 5.2 km round the town at 1 m, and 9 x 12.2 km round the whole lake at 2 m (terrain) and 4 m (surface). The terrain model is the ground; the surface model less the terrain model is every tree's height and every roof's shape. Fetched and baked by `pipeline/island_high_places.py`.
- **Building footprints, roads, the funicular's line, the churches' rings.** OpenStreetMap through Overpass, map as of 2026-10-08T03:24Z, 9,307 elements. Licence ODbL, © OpenStreetMap contributors. Each roof is fitted to the surface model inside its OSM footprint by `pipeline/island_high_places_town.py`.
- **Ridges beyond the bowl** (for when the sun first reaches each place): Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA.
- **Sun positions** are computed (NOAA's solar position formulas, with refraction) for 28 April 2025, 06:00 to 08:30 CEST; the minute the sun first reaches each cell is worked out from the surveyed surface (trees and roofs included) and those ridges.
- **The two churches** are modelled by hand: plans from their OSM rings, heights from the surface model (the Evangelical church's tower 44 m over the lake, its ridge 22 m), openings and proportions from Jack's own stack photograph; nothing copied from any other picture.
- **Colours** of forest, rock, walls and roofs are read from Jack's stack photograph by region.
- **Modelled, not measured** (stand-ins nobody can check): the lake's bed (no bathymetry of the Hallstätter See is open: it falls from each shore at the slope of the ground above it toward the published 125 m); which trees are broadleaved and which conifer, and each crown's width (their places and heights are surveyed); snow on the high ground; the survey is of September 2025 and the photograph of April 2025.
