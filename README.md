# Archipelago

A WebGPU/WebGL2 real-terrain island engine built with Three.js and Astro, plus a zero-API-key pipeline and agent skill for turning any coordinate or geotagged photograph on Earth into a rotatable 3D terrain slab.

Archipelago powers the six interactive islands on my photography website (Abisko, Australia, High Places, Holy Cities, Sand to Sea, and Wyoming). Each island is built from real survey elevation, satellite/map data, historical weather, and the exact sun angle at the moment the photograph was taken. None of my personal photographs are in this repository, so the repo ships with a standalone starter viewer and three open-data sample islands (Half Dome, Grand Teton, and Cap de Formentor) that run out of the box.

[Quickstart](#quickstart-60-seconds) · [Build your own island](#build-an-island-from-any-coordinate) · [Agent skill](#use-with-coding-agents) · [Engine architecture](#engine-architecture) · [Sources and license](#sources-and-license)

## Quickstart (60 seconds)

Requires **Node.js 22+**.

```bash
cd site
npm install
npm run starter
```

Open **http://localhost:4321/starter.html**. You can orbit, zoom, and switch between three pre-baked real-terrain slabs (**Half Dome, Yosemite**, **Grand Teton, Wyoming**, and **Cap de Formentor, Mallorca**) rendered on the same WebGPU/WebGL2 engine that drives the full site.

## Build an island from any coordinate

`starter/make_island.py` generates a new island anywhere on Earth using free, zero-API-key open data: global 16-bit elevation from AWS Open Data Mapzen/Terrarium tiles and hourly historical conditions from the Open-Meteo Archive API (ECMWF IFS).

```bash
pip install pillow

# From coordinates and a UTC timestamp
python3 starter/make_island.py \
  --lat 47.5622 --lon 13.6493 --size-km 6 \
  --utc 2025-04-28T05:30:00Z --bearing 250 \
  --name hallstatt --title "Hallstatt, Austria"

# Or read GPS, capture time, and compass bearing from a geotagged photo (requires exiftool)
python3 starter/make_island.py --photo path/to/photo.jpg --size-km 6 --name my-trip
```

Refresh **http://localhost:4321/starter.html** and your new island appears in the top-right switcher, lit by the real sun position for that exact coordinate and timestamp.

## Use with coding agents

`skills/photo-to-island/SKILL.md` is an agent skill compatible with Claude Code, Codex, and Antigravity. Point an agent at it with a photograph (or coordinates and a capture time) to:

1. Extract location, capture time, and camera bearing from EXIF or map landmarks.
2. Generate the real heightfield and historical weather record with `starter/make_island.py`.
3. Upgrade the slab with custom TSL surface layers, shallow water, vegetation, or national LiDAR DEMs on the `IslandDef` interface (`site/src/islands/types.ts`).
4. Match a camera pose against real DEM ridgelines and verify visual quality and 60 fps frame budgets headlessly.

## Engine architecture

- **Renderer and LOD (`site/src/islands/`):** WebGPU via Three.js TSL with automatic WebGL2 fallback (`renderer.ts`), continuous distance-dependent LOD terrain patches with zero-pop transitions (`cdlod.ts`), procedural cut-slab skirts and plinth (`slab.ts`), and a live frame-budget governor (`governor.ts`) that steps render scale before dropping frames.
- **Ground, sky, and water:** Multi-scale triplanar TSL materials with frequency-filtered detail to eliminate tiling and moire (`ground.ts`), astronomical sun placement (`sun.ts`), atmospheric sky (`sky.ts`), and an interactive shallow-water wave/foam solver (`water/`).
- **Survey pipeline (`pipeline/`):** Python scripts for ingesting national LiDAR/DEMs, Sentinel-2 imagery, OpenStreetMap vectors, Open-Meteo historical weather, GFZ geomagnetic Kp records, and camera-vantage ridgeline solvers (`pipeline/australia_vantage/`).
- **Headless verification (`tools/page-checks/`):** Automated GPU screenshot, shader-compile, and frame-timing checks used during development to keep islands smooth across hardware.

## What is in this repo (and what is not)

- **Included:** The full island engine (`site/src/islands/`), the six trip island implementations, the standalone starter viewer (`site/starter.html` and `site/src/islands/starter-app.ts`), the `starter/make_island.py` generator, three pre-baked open-data sample islands (`site/public/_islands/custom/`), the `skills/photo-to-island/` skill, the `pipeline/` survey code, and `tools/`. The full scrubbed development history since September 29, 2026 lives on the `history` branch.
- **Not included:** My personal photographs (they live on the website, never in Git) and the large pre-rendered fallback videos. The full site build (`npm run build`) validates photo renditions from my local archive; use `npm run starter` or `npm run build:starter` to run and build the standalone island engine cleanly without private photos.

## Sources and license

Every third-party dataset, elevation survey, and CC0 texture is attributed in [`site/src/islands/SOURCES.md`](site/src/islands/SOURCES.md).

Code in this repository is MIT licensed ([LICENSE](LICENSE)). Third-party datasets, maps, and textures remain under their respective licenses.
