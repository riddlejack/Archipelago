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

## Holy Cities (`site/src/islands/holy-cities/`)

| Source | What is used | Where | Licence |
| --- | --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org/copyright), through the Overpass API (base 2026-10-08; the query is `data/query.overpassql`) | The plan as mapped: the basilica's footprint and the parts on its roof, the colonnade's outline, the corridors, the obelisk, the fountains, bollards, lamps, the paving's spokes; the site's axis (88.34 degrees, the dome's centroid to the obelisk's) | `data/plan.json` (written by `data/build-plan.py`), `frame.ts` | © OpenStreetMap contributors, ODbL 1.0 |
| Paul Letarouilly and Alphonse Simil, *Le Vatican et la basilique de Saint-Pierre de Rome*, vol. 1 (Paris, 1882), plates 7, 22 and 24, in ETH-Bibliothek Zürich's scans (e-rara) | The dome's measured section: the drum, both shells, the lantern, the ball and cross, the levels at the crossing. Traced by the Holy Cities room's first thread; figures only | `site/src/pages/lab/_holy-cities-dome-data.ts`, read by `dome*.ts` and `basilica*.ts` | Public domain |
| The Vatican, "St. Peter's Basilica, augmented reality" (vatican.va/content/vatican/en/ra.html and its pages) | Published dimensions: the façade, the obelisk, the fountains, the colonnade's counts and lengths, the dome's diameters, the sundial, the wind discs, the centre stones | `published.ts` | Facts; no text or image taken |
| Marcello Villani, *Il colonnato di piazza S. Pietro* (Roma: Gangemi, 2016), the author's copy in the Università "G. d'Annunzio" repository | Bernini's own figures for the oval (890 by 670 palmi, Serlio's fourth figure), 142 columns and 44 pilasters an arm, the order's dimensions in palmi | `published.ts`; the room's `_rome-data.ts` | Facts and short quotations; nothing reproduced |
| Italian and English Wikipedia, "Piazza San Pietro", "St. Peter's Square" | The 3% rise toward the façade; the colonnade's three steps; the obelisk's 41 m to the cross | `published.ts`, `levels.ts` | Facts (CC BY-SA text not reproduced) |
| ECMWF ERA5 reanalysis through the Open-Meteo historical weather API | The wind and cloud over the square on 13 April 2025 (modelled, not measured) | the room's `_palms-wind.json` | CC BY 4.0 |
| Jack's own photographs of 13 and 14 April 2025 | Measured from, never shown: the dome's outline and details (from the north), the square, its paving and the roofs (from the lantern's walkway), the colonnade's order and saints | checks, and each module's ESTIMATED list | His |

Modelled, not measured, and said so where it is done: the ground's levels (`levels.ts`: no survey; open surface models smear the basilica across the square); the evening's floods (`materials.ts`: where the lights stand and how bright they are is drawn from how the place looks at night, not from a lighting plan); every stone's weathering. Each module's header lists its own estimated dimensions.

Looked at, nothing taken: third-party 3D models of St Peter's (none fetched; Jack has ruled that an open-licensed one may be used, credited, where it agrees with the plans).

## Engine and Australia, step 2: the ground (appended by the core's step 2 executor, October 8, 2026)

Engine (`ground.ts`, `light.ts`, `renderer.ts`, `pipeline/island_heights.py`):

- **Khronos PBR Neutral tone mapping** (the curve an island may ask for with `def.light.tone: 'neutral'`). Drawn by three.js's own `NeutralToneMapping` (MIT, © three.js authors; the curve is the Khronos Group's, published in the glTF Sample Viewer under Apache 2.0). Its arithmetic is copied in plain numbers into `renderer.ts` (`neutral`) so the void and the plinth can be drawn to come out at fixed colours, as the ACES fit already is.
- **A hash of a 2D cell** in `ground.ts` (`hash21`): Dave Hoskins, "Hash without Sine" (Shadertoy 4djSRW), MIT, © 2014 David Hoskins. Four lines, written again in TSL.
- **three.js r186**, as before, now also: `ClippingGroup` (what `ctx.cutPlanes` is for), the PMREM filtering of the drawn sky, `hash` (PCG, from pcg-random.org by way of three's `nodes/math/Hash.js`). MIT.
- **OpenCV** 5.0 (`opencv-python-headless`, Apache 2.0; already pinned in `pipeline/requirements.txt`): distance transforms, the bilateral filter and morphology in `--sculpt cliffs`. Offline only; nothing of it ships.
- Written here, no code taken: the ground's layers (each scale of a texture divided by its own blur and faded by its footprint; the same idea as the "detail texture over a macro variation" of game terrains), the bedding, joints and sparkle, the sky map, the sky-visibility raster (horizon angles on eight bearings), and the cliff sculpt.

Australia (`australia/def.ts`); textures from [Poly Haven](https://polyhaven.com), all CC0, fetched at 2K by `pipeline/island_textures.py` into `site/public/_islands/_textures/` (its `manifest.json` has the pages and hashes):

| Set | Texture | Authors | Used for |
| --- | --- | --- | --- |
| a (default) | Aerial Beach 01 | Rob Tuytel | the beach and the seabed |
| a | Cliff Side | Dario Barresi, James Ray Cock, Jenelle van Heerden | the limestone of the cliffs, the stacks and the cut faces |
| a | Aerial Grass Rock | Rob Tuytel | the heath |
| b | Aerial Beach 02 | Rob Tuytel | the beach and the seabed |
| b | Worn Rock Natural 01 | Dimitrios Savva, Rob Tuytel | the limestone |
| b | Leafy Grass | Charlotte Baglioni | the heath |

Not measured, and said so in `heights.json` (`stand_ins`): the steepness of every cliff and stack (sculpted from the 5 m grid's slumped banks: walls at about 81 degrees on the line where the measured slope was half-way up, the stacks' faces in drawn tiers, the wall's line moved by up to about 3 m of drawn noise), and the seabed round each stack. Heights of the clifftop, the stacks' crowns and the beach are the survey's.

Colours of the sand, the rock and the heath are read from Jack's cover photograph (australia-20260317-003); the beds, joints, stains and the wet band are drawn.

The water (`water/reference.ts`, `water/solver.ts`): the shallow-water scheme is written from G. S. Stelling and S. P. A. Duinmeijer, "A staggered conservative scheme for every Froude number in rapidly varied shallow water flows", Int. J. Numer. Meth. Fluids 43 (2003): the staggered layout, the upwinded face depth, the momentum-conserving advection. Read, with two ideas carried over and no code: Saltreach (`iamtechartist/coastal-simulation`, MIT, © 2026 Techartist): the face depth above the higher of two beds, and a foam source that asks for water arriving at a front. Read as the alternative and not used: `lisyarus/webgpu-shallow-water` (MIT, © 2024 Nikita Lisitsa). The switch between breaking and non-breaking equations on wave height over depth is the idea of Tonelli and Petti (Coastal Engineering 56, 2009) and Tissier et al. (Coastal Engineering 67, 2012). `cankilic-gh/shore-water` has no licence and was not opened. Swell and sea level: Open-Meteo Marine, 17 March 2026 (CC BY 4.0), from the room's record.

The water's surface (`water/surface.ts`): written here, no file ported. Formulas: the mean Fresnel fit of E. Bruneton, F. Neyret and N. Holzschuch, "Real-time realistic ocean lighting using seamless transitions from geometry to BRDF" (2010; their demo code is BSD-3, none taken); the mean square slope of wind ripples from C. Cox and W. Munk (1954); specular antialiasing after A. Kaplanyan et al.; the shadow-only lighting follows three.js `ShadowMaskModel` (MIT). Wind for the ripples: Open-Meteo (ECMWF), 17 March 2026, from the room's record.

The foam (`water/foam.ts`, and the FOAM part of `water/surface.ts`): the transport pass's scheme (bore, impact and advancing-edge sources; semi-Lagrangian foam; material coordinates carried and restored; a wetness memory) follows `src/simulation.js` `transport` of Saltreach (`iamtechartist/coastal-simulation`, MIT, © 2026 Techartist). The lace cut from noise contours rather than Voronoi cells follows `laceLayer` / `lace` in `shaders.js` of `aiimpl/reality-js` (MIT, © 2026 ai_impl). `cankilic-gh/shore-water` was not opened.

## Abisko (`site/src/islands/abisko/`)

| Source | What is used | Where | Licence |
| --- | --- | --- | --- |
| Copernicus DEM GLO-30 Public (tiles N68 E018, N68 E019) | The ground's tilt and shoreline at true scale, and the skyline squeezed onto the `fells` cut's rim; drifts, the shore's ridge and the snow on the ice are drawn (`data/*.json` say so) | `pipeline/island_abisko.py` to `site/public/_islands/abisko/*.bin` | Copernicus DEM licence (free of charge to the general public); © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA |
| INTERMAGNET, Abisko observatory (ABK), one-minute X, 20 to 24 March 2025 | The aurora's brightness, restlessness and richness, minute by minute (the room's record and mapping, `atmosphere/aurora/activity.ts`) | `record.ts` | INTERMAGNET data terms (as the Abisko room's colophon states them) |
| Open-Meteo Historical Weather API (ECMWF IFS) | The modelled wind for the record's hours: the drifts' direction, the spindrift, the sway | `record.ts` | CC BY 4.0, Open-Meteo.com |
| HYG star database v4.4 | Star positions and magnitudes over the island | `aurora-stars.ts` (from `atmosphere/sky/generated/stars.json`) | CC BY-SA 4.0, astronexus |
| Jack's photograph `abisko-20250324-012` and `abisko-20250322-007` | The island's colours (sampled), the pine's outline (traced), the ice's colours | `pipeline/island_abisko_palette.py`, `tree-trace.ts`, `ground-tex.ts` | his own |

Modelled, not measured: the lake bed under the ice (shaped from the shore), the ice's thickness on the cut face (0.8 m), the pine's place on the slab (a stand-in until Jack gives it).

## Wyoming survey (appended by the island's survey executor, October 8, 2026)

Fetched by `pipeline/wyoming_survey.py fetch` into `pipeline/terrain_cache/source/wyoming-survey/` (gitignored; `raw/manifest.json` holds each file's url, size and sha256). Plan phase: used for the two sheets in `docs/photography-run/islands/frames/`, not yet on the island.

| Source | What is used | Where | Licence |
| --- | --- | --- | --- |
| USGS 3DEP 1 m DEM, project WY_GrandTetonNP_D22 (tiles x53y485, x53y486, x54y485, x54y486; published 2025-01-23; lidar flown 2022-09-23) | The bare earth of the ranch box inside the park (79% of it), its hillshade | `wyoming_survey.py` to `dem-1m.tif`, `hillshade-1m.tif` | Public domain (USGS) |
| USGS 3DEP 1 m DEM, project WY_North_Converse_2020_D20 (same four tiles; published 2024-03-22; lidar flown May to August 2021) | The ground where D22 stops, south and east of the park line (21% of the box, the cover photograph's hilltop among it) | `dem-1m.tif` | Public domain (USGS) |
| USGS 3DEP 1 m DEM, project WY_GrandTetonElkRefuge_2014 (published 2020-03-30) | Fetched as the last fallback; no cell of the box needed it | none | Public domain (USGS) |
| USGS 3DEP lidar point cloud WY_GrandTetonNP_D22 (73 LAZ tiles; published 2025-01-14; flown 2022-09-23) | The 0.5 m height-above-ground model inside the park | `chm-0.5m.tif` | Public domain (USGS) |
| USGS 3DEP lidar point cloud WY_North_Converse_2020_D20 (34 LAZ tiles; published 2023-04-07; flown 2021) | The same model outside the park | `chm-0.5m.tif` | Public domain (USGS) |
| USDA FSA NAIP 2022, 0.6 m, four bands (six quarter quads, acquired 2022-07-19), via Microsoft Planetary Computer STAC collection `naip` | The imagery on both sheets | `naip.tif` | Public domain (USDA FSA) |
| NPS Land Resources Division, NPS Boundary (TractsNet), unit GRTE (edited 2025-03-13; fetched 2026-10-08) | Grand Teton National Park's boundary line | `raw/nps/grte-boundary.geojson` | Public domain (NPS) |
| OpenStreetMap via the Overpass API (fetched 2026-10-08) | Lines and labels only: the highway, paths and tracks, the Snake River, the ranch's buildings | `raw/osm/overpass.json` | ODbL 1.0, © OpenStreetMap contributors |
- Abisko, the sled dogs' base mesh (Oct 8, 2026): "Grey Wolf Rebuilt" by kenchoo (https://sketchfab.com/3d-models/grey-wolf-rebuilt-c0fd1738fa31413b906e2914f5a332b9), CC BY 4.0, itself rebuilt from "Grey Wolf" by all of life (https://sketchfab.com/3d-models/grey-wolf-6a9f281a9fb344f3a7b8bcab3c6f4c9a), CC BY 4.0. Credit: This work is based on "Grey Wolf Rebuilt" by kenchoo, licensed under CC-BY-4.0. Leaned to an Alaskan husky and recoated from Jack's dog photographs of 24 March 2025; raw download in pipeline/terrain_cache/source/sketchfab/grey-wolf-rebuilt/ (ignored).
- Abisko, the musher and Jack on the sled (`site/public/_islands/abisko/figures.bin`, made by `pipeline/abisko_figures.py`): MakeHuman base mesh, macro targets and default rig through MPFB 2 (MakeHuman community, makehumancommunity.org); MakeHuman's output is CC0 (the MakeHuman FAQ). No MakeHuman clothing asset is used: the parkas, hoods, ruff, trousers, boots and mitts are made in the script from the posed body. MPFB 2 is GPL-3.0-or-later and Blender GPL-2.0-or-later, both run in the pipeline only; none of their code ships.
- Abisko island, the land's close snow grain (ground.ts, pipeline/island_abisko_snow.py): Poly Haven snow_02 by Rob Tuytel, normal map (nor_gl 2k), high-passed and Gaussianised for histogram-preserving stochastic tiling (Heitz and Neyret 2018); CC0 (https://polyhaven.com/a/snow_02).
- Australia island, land and seabed (`site/src/islands/australia/lookout/` and `near/`, baked by `pipeline/island_australia.py`): Victorian Coastal Digital Elevation Model 2021 (VCDEM 2021), 2.5 m, metres AHD; 2007 topographic LiDAR on land, 2008-09 airborne bathymetric LiDAR (LADS) at sea, the 'noblend' survey filled from the 'blend' product in its gaps (https://discover.data.vic.gov.au/dataset/victorian-coastal-digital-elevation-model-2021-vcdem-250cm); CC BY 4.0. Notice: © The State of Victoria, Department of Energy, Environment and Climate Action. Used for the heights of the clifftop, cliffs, beach, stacks and the measured seabed; the stacks' skirts, ledges, scour, ripples and gutters drawn over it are named in each heights.json's `stand_ins`.
- Holy Cities: PST-A LiDAR Lazio (Ministero dell'Ambiente e della Sicurezza Energetica), contract 140, tile D41901245_0101, 1 m DTM and first- and last-return DSM, flown 2 May 2008; CC BY 4.0 (metadata m_amte:299FN3:d53d84c9-75c5-44fb-9d7e-88f4b22db95f); fetched through the "Download Banca Dati PST" app's backend by `pipeline/holy_cities_lidar.py`; the neighbours' heights and roofs (`holy-cities/neighbours-roofs.ts`, written by `holy-cities/data/build-context.py`).
- Holy Cities: P.-M. Letarouilly, *Le Vatican et la basilique de Saint-Pierre de Rome*, vol. 2, Palais pontifical pl. 28 (Internet Archive `00817079.31124.emory.edu`, leaf n205), public domain: the Apostolic Palace's front (window storeys, surrounds, pediments, string courses) in `holy-cities/neighbours-front.ts`; window dimensions estimated by eye.
- Holy Cities, the Palm Sunday crowd's people (`site/public/_islands/holy-cities/people.bin`, made by `pipeline/holy_cities_people.py`, read by `holy-cities/people.ts`): MakeHuman base mesh, macro targets and default rig through MPFB 2 (MakeHuman community, makehumancommunity.org); MakeHuman's output is CC0 (the MakeHuman FAQ). No MakeHuman clothing or hair asset is used: coats, trousers, shoes, hair and the sunglasses band are made in the script from the posed body; colours sampled from Jack's frames rome-first-20250413-006 and -009. MPFB 2 is GPL-3.0-or-later and Blender GPL-2.0-or-later, both run in the pipeline only; none of their code ships.

## The world layer (`site/src/islands/sky.ts`, `pipeline/island_sky.py`)

| Source | What is used | Where | Licence |
| --- | --- | --- | --- |
| A. J. Preetham, P. Shirley, B. Smits, "A Practical Analytic Model for Daylight", SIGGRAPH 1999 | The clear sky's shape for the record's sun (the Perez distribution with the paper's turbidity fits, the zenith's luminance and colour): the sky's gradient to the zenith in the maps, the glow round the sun in the dome, and the ratio of the direct sun to the zenith sky that sets the sun's strength | `pipeline/island_sky.py`, `sky.ts` | written from the paper's equations; no code ported |
| F. Kasten, A. T. Young, "Revised optical air mass tables and approximation formula", Applied Optics 28, 1989 | The air mass the sun's light crosses at its altitude | `sky.ts` (sunThroughAir) | the published formula |
| J. E. Hansen, L. D. Travis, "Light scattering in planetary atmospheres", Space Science Reviews 16, 1974 | The Rayleigh optical depth by wavelength (the sun's colour through the air) | `sky.ts` | the published fit |
| H. Koschmieder (1924), the meteorological range | Visibility as extinction, 3.912 / V: the haze on the island and the aerosol depth (with an Angstrom exponent of 1.3 over a 1.2 km layer, an assumption) | `sky.ts`, `pipeline/island_sky.py` | the published relation |
| Jack's photographs `australia-20260317-003`, `-005`, `-015`; `hallstatt-apr-20250428-001`, `-003`, `-005` | The sky's tint by bearing and the colours under the horizon (sampled; each bearing and how sure it is in the map's JSON) | `pipeline/island_sky.py` to `site/public/_islands/_sky/` | his own |
- Australia island, the heath (`australia/heath.ts`, `australia/heath/`, the `heath` ground layer in `australia/def.ts`): the soil under the plants is Poly Haven Brown Mud Leaves 01 by Rob Tuytel, CC0 (https://polyhaven.com/a/brown_mud_leaves_01; diff and nor at 2K, fetched by `pipeline/island_textures.py fetch brown_mud_leaves_01`), replacing Aerial Grass Rock in set a; the plants are drawn here, no model or photograph in them: where they grow from DEECA's EVC benchmarks for Coastal Tussock Grassland and Coastal Headland Scrub and the 1998 park plan (cover shares, heights, the slumps at the cliff's foot), the leaves drawn on a canvas from the species' descriptions (VicFlora, Royal Botanic Gardens Victoria: Olearia axillaris, Rhagodia candolleana, Alyxia buxifolia, Leucopogon parviflorus, Leucophyta brownii, Poa poiformis, Carpobrotus rossii, Tetragonia implexicoma), colours read from Jack's frames australia-20260317-003, -010, -015, -018; openly licensed photographs by others (Wikimedia Commons, CC BY / BY-SA: Ymblanter, sailko, Ank Kumar) looked at for the slumps and the clifftop only, no pixels copied; the wind is the record's (Open-Meteo, 2.96 m/s from 199 degrees).
- Sand to sea island, the Far de Formentor (`sand-to-sea/lighthouse.ts`, `sand-to-sea/lighthouse-plan.json`, written by `pipeline/island_sand_to_sea_lighthouse.py`; October 8, 2026): every height from the PNOA LiDAR third coverage, Modelo Digital del Terreno MDT50CM and Modelo Digital de Superficies MDS50CM, sheet 0645-2-2 (Instituto Geográfico Nacional / CNIG, CC BY 4.0, "MDT50cm-cob3 / MDS50cm-cob3 2022-2025 CC-BY 4.0 scne.es"); the plan of the keeper's house, the tower and the annexes from the INSPIRE BuildingPart service of the Dirección General del Catastro (parcel 07042A00900231; used transformed, as its licence allows: registered onto the LiDAR and reduced to rectangles and heights; the raw parts are not redistributed); the road's retaining walls and the steps from OpenStreetMap (ODbL, © OpenStreetMap contributors; ways 474019777, 589895844 and the `highway=steps` ways round the house); the terraces' outlines compared against the PNOA 2024 25 cm orthophoto (IGN / IDEIB ImageServer `PNOA_2024_BAL_22_25cm`, CC BY 4.0, "Orto 2024 – www.scne.es"), not drawn from it. Looked at for the finishes and the tower's proportions only, no pixels used: Wikimedia Commons `Far_de_Formentor_02.jpg` (H. Helmlechner, CC BY-SA 4.0), `Mallorca_(22436811210).jpg` and `Mallorca_(22436783360).jpg` (Sergei Gussev, CC BY 2.0), `Pollença,_Balearic_Islands,_Spain_-_panoramio_(257).jpg` (CC BY-SA 3.0), `Cap_Formentor_2015.jpg` (Thomas Wolf, CC BY-SA 3.0 de), `Mallorca_-_Leuchtturm_am_Kap_Formentor13.jpg` (FAL; the Ports de Balears sign: 210 m, Fl(4) W 20 s, the 1971 optic) and the panoramio frames (86) to (88), (239), (240), (268); the GOIB 2023 15 cm orthophoto (licence not confirmed), for the tower's shadow and position only. Jack's frame mallorca-20250406-013 gives his vantage (solved from its light trails on the road at the 50 cm terrain's heights).
- Sand to sea, Far de Formentor's lamp height (Oct 8, round two): the model stands at the survey, not the published figure. Published focal plane 210 m (Autoridad Portuaria de Baleares, farsdebalears.org; light list E 0296). Measured: the lantern's middle at about 194.6 m and the vane at 199.27 m in PNOA's 50 cm surface model (MDS50CM COB3, CC BY 4.0, scne.es), agreeing with a solve of Jack's lighthouse frame from its light trails (lamp 194.5 m, his eye 178.76 m). The director accepted the survey over the published 210 m.
