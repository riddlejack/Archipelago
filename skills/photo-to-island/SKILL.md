---
name: photo-to-island
description: Turn a photograph's real location and capture time into a rotatable WebGPU/WebGL2 3D terrain island on the Archipelago engine. Use when creating a new island from coordinates, EXIF metadata, or a reference photo, matching a camera vantage to real elevation, or tuning ground/water/sky shaders.
---

Build a real-terrain Archipelago island grounded in survey elevation, actual sun angle, and historical weather rather than hand-sculpted terrain.

## Workflow

### 1. Ground the location and instant
- Read GPS coordinates, UTC timestamp, and compass bearing from the photo's EXIF (`exiftool -n -GPSLatitude -GPSLongitude -GPSImgDirection -DateTimeOriginal -OffsetTimeOriginal <photo>`).
- When EXIF lacks GPS or direction, anchor the place from named landmarks on OpenStreetMap or a national elevation viewer and record the coordinates and approximate UTC instant explicitly.
- **Done when:** `(lat, lon, utc, bearing)` are recorded and verified on a map.

### 2. Bake the real heightfield and weather record
- Run the zero-API-key starter generator from the repo root:
  ```bash
  python3 starter/make_island.py \
    --lat <lat> --lon <lon> --size-km <km> \
    --utc <YYYY-MM-DDTHH:MM:SSZ> --bearing <deg> \
    --name <slug> --title "<Display Name>"
  ```
- Inspect the printed elevation range (`min_m..max_m`) and `has_water` flag. If the ridge or coastline clips at a slab border, re-run with a wider `--size-km` or shifted center.
- For sub-5 m detail (cliffs, sea stacks, streets), swap the Terrarium heightfield for a national LiDAR DEM (`pipeline/island_heights.py` writes the same `uint16-le` `heights.bin` + `heights.json` contract).
- **Done when:** `site/public/_islands/custom/<slug>/{heights.bin,heights.json,island.json}` exist, `min_m < max_m`, and the key landform sits cleanly inside the slab.

### 3. Preview in the live WebGPU island engine
- Start the standalone viewer:
  ```bash
  cd site && npm install && npm run starter
  ```
- Open `http://localhost:4321/starter.html?island=<slug>`.
- Confirm the slab renders with physically accurate sun direction (`site/src/islands/sun.ts`), cut-slab skirts, shadows, and shallow water (when `min_m <= 1 m`).
- **Done when:** the island orbits smoothly with zero console errors or WebGPU/WebGL2 shader compile failures.

### 4. Promote from starter slab to bespoke island (optional)
When a scene needs custom rock strata, vegetation, sea bathymetry, or a camera pose matched to a photograph:
1. Create `site/src/islands/<slug>/def.ts` implementing `IslandDef` (contract at the top of `site/src/islands/types.ts`).
2. Supply `def.surface` (`GroundSpec` in `site/src/islands/ground.ts`) to layer multi-scale triplanar rock, grass, sand, or snow from `site/public/_islands/_textures/` with zero visible tiling.
3. Supply `def.water` (`site/src/islands/water/`) for coastal depth absorption, waves, and shore foam.
4. Match camera vantage to the photograph by projecting DEM ridgelines from candidate `(east, north, height, yaw, pitch, fov)` poses against the photograph's horizon silhouette (reference solver: `pipeline/australia_vantage/`).
- **Done when:** the posed camera matches the photograph's skyline silhouette and the orbit view holds clean edges from all four corners.

### 5. Verify visually and check frame budget
- Capture headless screenshots from orbit, low angle, and posed vantage, and inspect every frame before finishing.
- Check both visual faults (floating skirts, UV tiling, NaN black pixels on steep cliffs, dark seams at waterlines) and frame stability (target 60 fps at tier 0; verify shader compilation finishes inside `mountIsland`'s reveal so there are zero mid-orbit stalls — see `tools/page-checks/`).
- **Done when:** every inspected view is visually clean and `npm run build:starter` passes.

## Engine contracts to respect
- **Heightfield format (`site/src/islands/heightfield.ts`):** `width * height` little-endian `uint16`, row-major, row `0` at far edge (`-z`, facing `up_bearing_deg`), column `0` at left edge (`-x`).
- **TSL material hygiene (`site/src/islands/ground.ts`):** assign shared TSL nodes to `toVar()` before branching inside `If`, and fade fine procedural frequency with `fwidth` to prevent moire while orbiting.
- **Privacy:** never commit personal photographs or recognizable people into a public repository; commit only terrain heightfields, procedural parameters, and CC0/open-licensed textures.
