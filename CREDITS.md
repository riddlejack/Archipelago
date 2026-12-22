# Whose work a Photocopy world is made of

Every world carries its own list of the data it used (`credits` in `world.json`, shown in the viewer, copied into HTML and GLB exports). This page is the whole list. If you share a world, a still or a film of one, keep its credits with it.

## Surface textures (`viewer/public/detail/`)

`viewer/tools/detail.py` bakes 24 close-up layers. Nine of them start from five scans by [Poly Haven](https://polyhaven.com), all [CC0](https://polyhaven.com/license): free for any use, credit not required and gladly given. Each has its own colour divided out, because in a world the colour is measured from above and only the grain comes from here.

| scan | by | layers |
| --- | --- | --- |
| [Brown Mud Leaves 01](https://polyhaven.com/a/brown_mud_leaves_01) | Rob Tuytel | soil, forest floor, scrub |
| [Leafy Grass](https://polyhaven.com/a/leafy_grass) | Charlotte Baglioni | grass, scrub |
| [Sand 03](https://polyhaven.com/a/sand_03) | Charlotte Baglioni | sand, lake and sea bed |
| [Cliff Side](https://polyhaven.com/a/cliff_side) | Dario Barresi, James Ray Cock, Jenelle van Heerden | rock |
| [Snow 02](https://polyhaven.com/a/snow_02) | Rob Tuytel | snow |

The other layers (asphalt, paving, gravel, field, cobble, mown grass, roof felt, deck, brick, clapboard, stucco, ashlar, barrel tile, shingle, standing seam, concrete) are drawn by `viewer/tools/detail.py` from noise and arithmetic. So are the window and leaf pictures in GLB exports (`photocopy/gltf.py`). `crag.webp`, the gullies on steep ground, is worn out of noise by simulated rain in `viewer/tools/crag.py`.

To bake them again: `cd islands/site && npm run islands:restore`, which fetches the scans, then `python viewer/tools/detail.py islands/site/public/_islands/_textures`.

## Open data (`photocopy/sources/`)

| what | credit it as | terms |
| --- | --- | --- |
| Buildings, roads, water, land use, places | Overture Maps Foundation, © OpenStreetMap contributors and others | [ODbL or CDLA Permissive 2.0, by theme](https://docs.overturemaps.org/attribution/) |
| Ground, whole world, 30 m | Copernicus DEM GLO-30, © DLR/Airbus, provided under COPERNICUS by the EU and ESA | [free, with the credit](https://registry.opendata.aws/copernicus-dem/) |
| Ground, whole world, where the others have holes | Terrain Tiles (Mapzen / AWS Open Data) | [free, with the credits of its own sources](https://registry.opendata.aws/terrain-tiles/) |
| Ground, United States, 10 m | USGS 3DEP 1/3 arc-second DEM | [public domain](https://www.usgs.gov/3d-elevation-program) |
| Roofs, trees and ground, United States | USGS 3D Elevation Program LiDAR point clouds | [public domain](https://registry.opendata.aws/usgs-lidar/) |
| Colour of the ground, 10 m | Contains modified Copernicus Sentinel-2 data | [free, with the credit](https://registry.opendata.aws/sentinel-2-l2a-cogs/) |
| Kind of land, 10 m | © ESA WorldCover project 2021, contains modified Copernicus Sentinel data | [CC BY 4.0](https://esa-worldcover.org/) |
| Aerial photographs, United States, 0.6 m | USDA NAIP aerial imagery via the USGS National Map | [public domain](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip) |
| Weather at the hour of the photo | Weather by Open-Meteo.com, ECMWF reanalysis | [CC BY 4.0](https://open-meteo.com/) |
| Where aurora could be seen | Kp index by GFZ Potsdam, doi:10.5880/Kp.0001 | [CC BY 4.0](https://kp.gfz.de/) |
| The globe's day and night | NASA Earth Observatory, Blue Marble and Black Marble | [free, with the credit](https://www.nasa.gov/nasa-brand-center/images-and-media/) |
| The globe's coasts, lakes and borders | Made with Natural Earth | [public domain](https://www.naturalearthdata.com/about/terms-of-use/) |

## The night sky (`viewer/public/night/`)

`viewer/tools/night.py` bakes it. The stars are the Yale Bright Star Catalog, 5th edition (D. Hoffleit and W. H. Warren Jr., 1991), as put into JSON by [Bretton Wade](https://github.com/brettonw/YaleBrightStarCatalog) (MIT). The outlines of the Milky Way are from [d3-celestial](https://github.com/ofrohn/d3-celestial), © 2015 Olaf Frohn (BSD 3-Clause); the star clouds and dust inside them are drawn.

## Code and networks

[three.js](https://threejs.org), MIT, © 2010-2026 three.js authors. Its notice is written into every HTML export.

People in photos are found by [U²-Net](https://github.com/xuebinqin/U-2-Net) (Qin et al. 2020), Apache 2.0, in the ONNX form that [rembg](https://github.com/danielgatis/rembg) publishes. It is downloaded once and runs on your machine.
